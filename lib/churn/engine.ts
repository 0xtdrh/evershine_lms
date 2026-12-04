/**
 * Step 4 (owner 4/12) — «who may leave» (server). Pure rules: ./rules.ts (churnRisk on top of the CRM family health).
 * One row per learning student (ACTIVE enrolment, not a recorded course), inside the person's places.
 * HIGH risk → an automatic task CHURN_RISK for the secretary (lib/work/auto-engine.ts); late tasks climb to the branch
 * manager by the usual rule (24 h to do it + 24 h late = 48 h, owner 4/12).
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { loadPlaces, type Who } from '@/lib/places/server'
import { ALL_PLACES, type Places } from '@/lib/places/rules'
import { churnRisk, type Churn } from './rules'

const DAY = 86_400_000
const ATTENDED = ['PRESENT', 'LATE']

export interface ChurnRow extends Churn { studentId: string; name: string; campusId: string | null; group: string | null; groupId: string | null; parent: string | null; phone: string | null }

export async function churnRows(places: Places): Promise<ChurnRow[]> {
  const today = new Date(`${cairoToday()}T00:00:00Z`)
  const since56 = new Date(today.getTime() - 56 * DAY), since28 = new Date(today.getTime() - 28 * DAY), since60 = new Date(today.getTime() - 60 * DAY)
  const enr = await prisma.studentEnrollment.findMany({
    where: { status: 'ACTIVE', classSection: { kind: { not: 'RECORDED' } }, student: { isActive: true, ...(places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }) } } as never,
    select: { id: true, studentId: true, classSectionId: true, classSection: { select: { className: true } }, student: { select: { firstName: true, lastName: true, campusId: true, guardians: { select: { firstName: true, lastName: true, phoneNumber: true }, take: 1 } } } },
    take: 4000,
  }) as unknown as { id: string; studentId: string; classSectionId: string; classSection: { className: string } | null; student: { firstName: string; lastName: string; campusId: string | null; guardians: { firstName: string | null; lastName: string | null; phoneNumber: string }[] } }[]
  if (!enr.length) return []
  const studentIds = [...new Set(enr.map((e) => e.studentId))]
  const [recs, lastAtt, overdue, complaints, ratings, renewals, follow] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollmentId: { in: enr.map((e) => e.id) }, attendanceDate: { gte: since56 } }, select: { studentEnrollmentId: true, status: true, attendanceDate: true }, orderBy: { attendanceDate: 'desc' } }),
    prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId'], where: { studentEnrollmentId: { in: enr.map((e) => e.id) }, status: { in: ATTENDED as never[] } }, _max: { attendanceDate: true } }),
    prisma.feeInvoice.groupBy({ by: ['studentId'], where: { studentId: { in: studentIds }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: today } }, _min: { dueDate: true } }),
    prisma.complaint.groupBy({ by: ['studentId'], where: { studentId: { in: studentIds }, status: { in: ['NEW', 'IN_PROGRESS', 'PENDING'] } }, _count: { _all: true } }),
    prisma.sessionFeedback.groupBy({ by: ['studentId'], where: { studentId: { in: studentIds }, rating: { lte: 2 }, createdAt: { gte: since60 } }, _count: { _all: true } }),
    prisma.renewalRequest.findMany({ where: { studentId: { in: studentIds }, status: { in: ['NO', 'PENDING'] } }, select: { studentId: true, classSectionId: true, status: true } }),
    prisma.learningFollowUp.findMany({ where: { studentId: { in: studentIds } }, select: { studentId: true, stage: true } }),
  ])
  const recBy = new Map<string, typeof recs>()
  for (const r of recs) recBy.set(r.studentEnrollmentId, [...(recBy.get(r.studentEnrollmentId) ?? []), r])
  const pct = (rows: typeof recs) => (rows.length ? Math.round((rows.filter((r) => ATTENDED.includes(r.status)).length / rows.length) * 100) : null)
  // one row per student: the enrolment with the most recent attendance (a student in two groups is judged on the busier one)
  const byStudent = new Map<string, (typeof enr)[number]>()
  for (const e of enr) {
    const had = byStudent.get(e.studentId)
    if (!had || (recBy.get(e.id)?.length ?? 0) > (recBy.get(had.id)?.length ?? 0)) byStudent.set(e.studentId, e)
  }
  const rows: ChurnRow[] = []
  for (const e of byStudent.values()) {
    const mine = recBy.get(e.id) ?? []
    const last = mine.filter((r) => r.attendanceDate >= since28), prev = mine.filter((r) => r.attendanceDate < since28)
    let streak = 0
    for (const r of mine) { if (ATTENDED.includes(r.status)) break; streak++ }
    const lastAt = lastAtt.find((x) => x.studentEnrollmentId === e.id)?._max.attendanceDate ?? null
    const due = overdue.find((x) => x.studentId === e.studentId)?._min.dueDate ?? null
    const ren = renewals.filter((r) => r.studentId === e.studentId)
    const c = churnRisk({
      attendancePct: pct(last), prevAttendancePct: pct(prev),
      overdueDays: due ? Math.floor((today.getTime() - due.getTime()) / DAY) : 0,
      openComplaints: complaints.find((x) => x.studentId === e.studentId)?._count._all ?? 0,
      lowRatings: ratings.find((x) => x.studentId === e.studentId)?._count._all ?? 0,
      renewalNo: ren.some((r) => r.status === 'NO'),
      renewalUnanswered: ren.some((r) => r.status === 'PENDING'),
      // a renewal question is asked N sessions before the end (renewal.settings.sessionsBefore, default 2)
      sessionsLeft: ren.some((r) => r.status === 'PENDING') ? 1 : null,
      daysSinceAttended: lastAt ? Math.floor((today.getTime() - lastAt.getTime()) / DAY) : null,
      absentStreak: streak,
      platformStage: follow.find((f) => f.studentId === e.studentId)?.stage ?? 0,
    })
    const g = e.student.guardians[0]
    rows.push({ studentId: e.studentId, name: `${e.student.firstName} ${e.student.lastName}`.trim(), campusId: e.student.campusId, group: e.classSection?.className ?? null, groupId: e.classSectionId, parent: g ? `${g.firstName ?? ''} ${g.lastName ?? ''}`.trim() : null, phone: g?.phoneNumber ?? null, ...c })
  }
  return rows.sort((a, b) => b.risk - a.risk)
}

/** The screen: rows of the person's places + counts. */
export async function churnList(user: Who, level?: 'HIGH' | 'WATCH' | 'LOW') {
  const rows = await churnRows(await loadPlaces(user))
  const counts = { HIGH: rows.filter((r) => r.level === 'HIGH').length, WATCH: rows.filter((r) => r.level === 'WATCH').length, LOW: rows.filter((r) => r.level === 'LOW').length }
  return { counts, rows: (level ? rows.filter((r) => r.level === level) : rows.filter((r) => r.level !== 'LOW')).slice(0, 400) }
}

/** For the automatic tasks: HIGH risk, every place; one task per student per 14 days (the ref changes every 14 days). */
export async function churnForTasks() {
  const period = Math.floor(Date.now() / (14 * DAY))
  return (await churnRows(ALL_PLACES)).filter((r) => r.level === 'HIGH').map((r) => ({ ...r, ref: `${r.studentId}:${period}` }))
}
