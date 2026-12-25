import { withMonthLock } from '@/lib/month-close/with-lock'
/**
 * POST /api/groups/[id]/session-teacher
 * Body: { date: string, teacherId: string | null }
 * Sets taughtByTeacherId on every attendance record for this group on this
 * date — separate from markedByTeacherId (who submitted the roster), since
 * a secretary or admin can record attendance on a teacher's behalf. This
 * never touches the attendance-saving flow itself; it's an independent,
 * optional correction step used for accurate per-session pay.
 */

import { canSeeGroup, canSeeTeacher } from '@/lib/places/server'
import { cairoToday } from '@/lib/dates/cairo'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import type { Role } from '@prisma/client'
import { isDay } from '@/lib/http/query'
import { realDay } from '@/lib/validation/day'

const bodySchema = z.object({
  date: realDay().refine((v) => v <= cairoToday(), 'A session that did not happen yet · الحصة لسه ماحصلتش'),
  teacherId: z.string().min(1).nullable(),
})

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'attendance', 'read')
  if (denied) return denied

  const { id } = await params
  const date = request.nextUrl.searchParams.get('date')
  if (!isDay(date)) return errors.validation({ errors: [{ path: ['date'], message: 'date is required' }] } as never)

  const record = await prisma.enrollmentAttendanceRecord.findFirst({
    where: { studentEnrollment: { classSectionId: id }, attendanceDate: new Date(date) },
    select: { taughtByTeacherId: true },
  })

  return successResponse({ taughtByTeacherId: record?.taughtByTeacherId ?? null })
}

async function POST_(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'attendance', 'update')
  if (denied) return denied

  const { id } = await params
  const group = await prisma.classSection.findUnique({ where: { id }, select: { campusId: true } })
  if (!group) return errors.notFound('Group')

  // M0: the group's place (or a single group given to this person)
  if (!(await canSeeGroup(session.user, id))) return errors.forbidden()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  if (parsed.data.teacherId) {
    const teacher = await prisma.teacher.findUnique({ where: { id: parsed.data.teacherId }, select: { id: true } })
    if (!teacher) return errors.notFound('Teacher')
    if (!(await canSeeTeacher(session.user, teacher.id))) return errors.forbidden()
  }

  const taught = await prisma.enrollmentAttendanceRecord.findFirst({ where: { studentEnrollment: { classSectionId: id }, attendanceDate: new Date(parsed.data.date) }, select: { taughtByTeacherId: true } })
  const result = await prisma.enrollmentAttendanceRecord.updateMany({
    where: {
      studentEnrollment: { classSectionId: id },
      attendanceDate: new Date(parsed.data.date),
    },
    data: { taughtByTeacherId: parsed.data.teacherId },
  })

  // rule 37: who gave the session decides who is paid for it
  if (result.count && taught?.taughtByTeacherId !== parsed.data.teacherId)
    await prisma.auditLog.create({ data: { userId: session.user.id, action: 'UPDATE', entityType: 'SessionTeacher', entityId: id, changes: { date: parsed.data.date, changed: { teacherId: [taught?.taughtByTeacherId ?? null, parsed.data.teacherId] } } } })
  return successResponse({ updated: result.count })
}

// S1316: a session of a closed month is refused by the month guard → a clear 409 MONTH_LOCKED
export const POST = withMonthLock(POST_)
