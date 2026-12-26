import { withMonthLock } from '@/lib/month-close/with-lock'
import { quietly } from '@/lib/errors/quiet'
import { cairoToday } from '@/lib/dates/cairo'
import { attendanceChanges, isOldAttendanceDay } from '@/lib/attendance/old-date'
import { groupWhere, requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, successResponse, createdResponse } from '@/lib/api-response'
import { presenceFields } from '@/lib/attendance/presence'
import { sessionModeOn, studentModesOn } from '@/lib/delivery/session-modes'
import { getRoomsSettings } from '@/lib/rooms/engine'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { markEnrollmentAttendanceSchema } from '@/lib/validation/academic'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { creditFor } from '@/lib/attendance/session-credit'
import { getTeacherByUserId, getTeacherClassSectionIds, teacherCanAccessClassSection } from '@/lib/academic/teacher-scope'
import type { Role } from '@prisma/client'
import { createStudentAbsenceAssessment } from '@/lib/penalties/assessments'
import { syncGroupProgress } from '@/lib/groups/sync-progress'
import { applyExcuses, afterAttendanceSaved } from '@/lib/attendance/after-save'
import { afterAttendanceForReport } from '@/lib/session-reports/engine'
import { markRefusal } from '@/lib/attendance/access'
import { qDay, qInt } from '@/lib/http/query'
import { isRealDay } from '@/lib/validation/day'

const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const

/**
 * A branch-scoped user may only mark attendance in their own branch, and a
 * teacher only in groups they are assigned to.
 */
async function assertCanMarkGroup(
  session: { user: { id: string; role: string; campusId?: string | null } },
  classSectionId: string,
  activeYearId?: string,
  attendanceDate?: string
) {
  // one rule for every way attendance is written (screen + Excel import): lib/attendance/access.ts markRefusal
  return markRefusal(session.user as never, classSectionId, activeYearId, attendanceDate)
}

/**
 * Group start date / 50% payment warning used to update only when someone
 * opened the group on the Groups page. Refresh right after attendance is saved.
 * Never allowed to break the attendance save.
 */
async function refreshGroupProgress(classSectionId: string, userId: string) {
  try {
    await syncGroupProgress(classSectionId, userId)
  } catch (err) {
    console.error('[ATTENDANCE_SYNC_PROGRESS]', err)
  }
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'attendance', 'read')
  if (denied) return denied

  const { searchParams } = new URL(request.url)
  const classSectionId = searchParams.get('classSectionId')
  const date = qDay(searchParams.get('date')) ? searchParams.get('date') : null
  const studentEnrollmentId = searchParams.get('studentEnrollmentId')
  const studentId = searchParams.get('studentId')
  const limit = qInt(searchParams.get('limit'), 60, 1, 200)

  // SECURITY: teachers only read their own groups; branch-scoped staff only
  // their branch (this used to return any group's attendance to any teacher).
  const role = session.user.role as Role
  let teacherGroupFilter: { classSectionId: { in: string[] } } | undefined
  if (role === 'TEACHER') {
    const teacher = await getTeacherByUserId(session.user.id)
    if (!teacher) return errors.forbidden()
    if (classSectionId && !(await teacherCanAccessClassSection(teacher.id, classSectionId))) {
      return errors.forbidden('You are not assigned to this section')
    }
    if (!classSectionId) teacherGroupFilter = { classSectionId: { in: await getTeacherClassSectionIds(teacher.id) } }
  }
  const places = role === 'TEACHER' ? null : await requestPlaces(session.user)

  const records = await prisma.enrollmentAttendanceRecord.findMany({
    where: {
      ...(studentEnrollmentId && { studentEnrollmentId }),
      ...(date && { attendanceDate: new Date(date) }),
      studentEnrollment: {
        ...(studentId && { studentId }),
        ...(classSectionId && { classSectionId }),
        ...(teacherGroupFilter ?? {}),
        ...(places && !places.all ? { classSection: groupWhere(places) } : {}),
      },
    },
    include: {
      studentEnrollment: {
        include: {
          student: { select: { firstName: true, lastName: true, rollNumber: true } },
        },
      },
    },
    orderBy: { attendanceDate: 'desc' },
    take: limit,
  })

  return successResponse(records)
}

/** Mark attendance for a class section on a given date (bulk-friendly single POST). */
async function POST_(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'attendance', 'create')
  if (denied) return denied

  let body: any
  try {
    body = await request.json()
  } catch {
    return errors.badRequest('Invalid JSON')
  }

  // Bulk: { classSectionId, attendanceDate, records: [{ studentEnrollmentId, status, remarks? }] }
  if (Array.isArray(body.records)) {
    const classSectionId = body.classSectionId as string
    const attendanceDate = body.attendanceDate as string
    if (!classSectionId || !attendanceDate) {
      return errors.validation({
        errors: [{ path: ['classSectionId'], message: 'classSectionId and attendanceDate required' }],
      } as never)
    }
    if (typeof attendanceDate !== 'string' || !isRealDay(attendanceDate)) return errors.badRequest('Not a real date · التاريخ ده مش موجود')

    const activeYear = await getActiveAcademicYear()
    if (activeYear?.isLocked) return errors.forbidden('Academic year is locked')

    const deniedGroup = await assertCanMarkGroup(session, classSectionId, activeYear?.id, attendanceDate)
    if (deniedGroup) return deniedGroup

    // SECURITY: every record must belong to THIS group (a teacher allowed on
    // group X could otherwise write attendance for any enrollment), and the
    // status must be a real one (bad values used to fail with a 500).
    const submitted = body.records as { studentEnrollmentId: string; status: string; remarks?: string; detail?: string | null; minutes?: number | null }[]
    if (submitted.some((r) => !ATTENDANCE_STATUSES.includes(r.status as (typeof ATTENDANCE_STATUSES)[number]))) {
      return errors.badRequest(`Status must be one of ${ATTENDANCE_STATUSES.join(', ')}`)
    }
    const ids = [...new Set(submitted.map((r) => r.studentEnrollmentId))]
    const inGroup = await prisma.studentEnrollment.count({ where: { id: { in: ids }, classSectionId } })
    if (inGroup !== ids.length) return errors.forbidden('Some students are not in this group')
    // hunt 18/12: a NEW record only for a student still in the group (an excluded / moved / not-yet-paid one was written
    // from a roster opened before the change); correcting a record that already exists stays allowed
    const notIn = await prisma.studentEnrollment.findMany({ where: { id: { in: ids }, status: { not: 'ACTIVE' } }, select: { id: true } })
    if (notIn.length) {
      const day = new Date(`${attendanceDate}T00:00:00.000Z`)
      const had = new Set((await prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollmentId: { in: notIn.map((e) => e.id) }, attendanceDate: day }, select: { studentEnrollmentId: true } })).map((r) => r.studentEnrollmentId))
      if (notIn.some((e) => !had.has(e.id))) return errors.conflict('A student left the group (or has not paid to join) since this list was opened: refresh the page · فيه طالب خرج من الجروب أو لسه ما دفعش يدخل من ساعة ما الكشف اتفتح: حدّث الصفحة')
    }

    const markedBy = await creditFor(session.user.id, classSectionId, attendanceDate)
    // Phase C: an approved parent excuse turns ABSENT into EXCUSED; remember the
    // old statuses so parents are only notified about real changes.
    const records = await applyExcuses(classSectionId, attendanceDate, submitted as {
      studentEnrollmentId: string
      status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
      remarks?: string
    }[])
    const before = new Map(
      (await prisma.enrollmentAttendanceRecord.findMany({
        where: { studentEnrollmentId: { in: ids }, attendanceDate: new Date(attendanceDate) },
        select: { studentEnrollmentId: true, status: true },
      })).map((r) => [r.studentEnrollmentId, r.status as string])
    )

    // 2-هـ (S2785): a sheet kept on a phone with no internet says what it saw; somebody else marked it differently since → ask him, never overwrite
    if (body.seen && typeof body.seen === 'object' && records.some((r) => { const now = before.get(r.studentEnrollmentId) ?? null; return now !== r.status && now !== ((body.seen as Record<string, unknown>)[r.studentEnrollmentId] ?? null) })) {
      return errorResponse('ATT_NEWER', 'Somebody marked this session after you · حد تاني سجّل الحصة دي بعدك', 409)
    }

    // a02 batch 5: how each student attended (his own way that day, else the session's) + detail / minutes
    const [sessionMode, studentModes, roomsSettings, enrolls] = await Promise.all([
      sessionModeOn(classSectionId, attendanceDate), studentModesOn(classSectionId, attendanceDate), getRoomsSettings(),
      prisma.studentEnrollment.findMany({ where: { id: { in: ids } }, select: { id: true, studentId: true } }),
    ])
    const studentOf = new Map(enrolls.map((e) => [e.id, e.studentId]))
    const extras = new Map(records.map((rec) => {
      const sub = submitted.find((x) => x.studentEnrollmentId === rec.studentEnrollmentId)
      const mode = studentModes.get(studentOf.get(rec.studentEnrollmentId) ?? '') ?? sessionMode
      return [rec.studentEnrollmentId, presenceFields({ status: rec.status, mode, detail: sub?.detail, minutes: sub?.minutes, sessionMinutes: roomsSettings.sessionMinutes })]
    }))

    const oldDay = isOldAttendanceDay(attendanceDate, cairoToday())
    const results = await prisma.$transaction(async (tx) => {
      const out = []
      for (const rec of records) {
        const ex = extras.get(rec.studentEnrollmentId)
        const row = await tx.enrollmentAttendanceRecord.upsert({
          where: {
            studentEnrollmentId_attendanceDate: {
              studentEnrollmentId: rec.studentEnrollmentId,
              attendanceDate: new Date(attendanceDate),
            },
          },
          create: {
            studentEnrollmentId: rec.studentEnrollmentId,
            attendanceDate: new Date(attendanceDate),
            status: rec.status,
            markedByTeacherId: markedBy,
            remarks: rec.remarks,
            ...ex,
          },
          update: {
            status: rec.status,
            markedByTeacherId: markedBy,
            remarks: rec.remarks,
            ...ex,
          },
        })
        out.push(row)
        await createStudentAbsenceAssessment(tx, {
          attendanceRecordId: row.id,
          attendanceDate: new Date(attendanceDate),
          markedByUserId: session.user.id,
        })
      }
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: oldDay ? 'UPDATE' : 'CREATE',
          entityType: 'EnrollmentAttendance',
          entityId: classSectionId,
          // S480: a late correction keeps who changed which student from what to what
          changes: oldDay ? { date: attendanceDate, count: out.length, oldDate: true, changed: attendanceChanges(before, records) } : { date: attendanceDate, count: out.length },
        },
      })
      return out
    })

    await refreshGroupProgress(classSectionId, session.user.id)
    // 2-B: a student attending this session RECORDED who already watched it is "present — watched", not absent
    let after = records
    if ([...extras.values()].some((x) => x.mode === 'RECORDED') && (await (await import('@/lib/attendance/recorded-watch')).autoRecordedForDate(classSectionId, attendanceDate)) > 0) {
      const now = new Map((await prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollmentId: { in: ids }, attendanceDate: new Date(attendanceDate) }, select: { studentEnrollmentId: true, status: true } })).map((r) => [r.studentEnrollmentId, r.status]))
      after = records.map((r) => ({ ...r, status: (now.get(r.studentEnrollmentId) ?? r.status) as typeof r.status })) // no "absent" message for who watched
    }
    await afterAttendanceSaved({ classSectionId, date: attendanceDate, before, after })
    await afterAttendanceForReport(classSectionId, attendanceDate)
    // G1: «نوفا» attendance points (nothing while the module is off; never breaks the save)
    void import('@/lib/nova/engine').then((m) => m.afterAttendance(classSectionId, attendanceDate)).catch(quietly('attendance → Nova points', undefined))
    // KITS 24/12: the session's consumables come off the place's stock once (nothing while the module is off; never throws)
    await (await import('@/lib/inventory/schedule')).consumeForSession(classSectionId, attendanceDate, session.user.id)
    void import('@/lib/partner-portal/attendance-send').then((m) => m.afterAttendanceForPartner(classSectionId, attendanceDate)).catch(quietly('attendance → partner report', undefined))
    return createdResponse(results, 'Attendance saved')
  }

  const parsed = markEnrollmentAttendanceSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  // SECURITY: the single-record path had no group/branch/teacher check at all.
  const target = await prisma.studentEnrollment.findUnique({
    where: { id: parsed.data.studentEnrollmentId! },
    select: { classSectionId: true },
  })
  if (!target) return errors.notFound('Enrollment')
  const activeYearSingle = await getActiveAcademicYear()
  if (activeYearSingle?.isLocked) return errors.forbidden('Academic year is locked')
  const deniedSingle = await assertCanMarkGroup(session, target.classSectionId, activeYearSingle?.id, parsed.data.attendanceDate)
  if (deniedSingle) return deniedSingle

  const markedBy = await creditFor(session.user.id, target.classSectionId, parsed.data.attendanceDate)
  const [single] = await applyExcuses(target.classSectionId, parsed.data.attendanceDate!, [
    { studentEnrollmentId: parsed.data.studentEnrollmentId!, status: parsed.data.status!, remarks: parsed.data.remarks ?? undefined },
  ])
  const previous = await prisma.enrollmentAttendanceRecord.findUnique({
    where: { studentEnrollmentId_attendanceDate: { studentEnrollmentId: parsed.data.studentEnrollmentId!, attendanceDate: new Date(parsed.data.attendanceDate!) } },
    select: { status: true },
  })

  const record = await prisma.$transaction(async (tx) => {
    const row = await tx.enrollmentAttendanceRecord.upsert({
      where: {
        studentEnrollmentId_attendanceDate: {
          studentEnrollmentId: parsed.data.studentEnrollmentId!,
          attendanceDate: new Date(parsed.data.attendanceDate!),
        },
      },
      create: {
        studentEnrollmentId: parsed.data.studentEnrollmentId!,
        attendanceDate: new Date(parsed.data.attendanceDate!),
        status: single.status,
        remarks: single.remarks,
        markedByTeacherId: markedBy,
      },
      update: {
        status: single.status,
        remarks: single.remarks,
        markedByTeacherId: markedBy,
      },
    })
    await createStudentAbsenceAssessment(tx, {
      attendanceRecordId: row.id,
      attendanceDate: new Date(parsed.data.attendanceDate!),
      markedByUserId: session.user.id,
    })
    return row
  })

  await refreshGroupProgress(target.classSectionId, session.user.id)
  await afterAttendanceSaved({
    classSectionId: target.classSectionId,
    date: parsed.data.attendanceDate!,
    before: new Map(previous ? [[parsed.data.studentEnrollmentId!, previous.status as string]] : []),
    after: [single],
  })
  await afterAttendanceForReport(target.classSectionId, parsed.data.attendanceDate!)
  void import('@/lib/nova/engine').then((m) => m.afterAttendance(target.classSectionId, parsed.data.attendanceDate!)).catch(() => undefined)
  return createdResponse(record)
}

// S1316: attendance of a closed month is refused by the month guard → a clear 409 MONTH_LOCKED
export const POST = withMonthLock(POST_)
