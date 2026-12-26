/**
 * POST /api/groups/[id]/students
 * Body: { studentId }
 * Adds a student to the group. If this student already has a WITHDRAWN
 * enrollment in this exact group (e.g. they were Excluded for non-payment
 * earlier), that enrollment is reactivated instead of creating a new
 * one — so their attendance and grading history, tied to that
 * studentEnrollmentId, is correctly still there when they come back.
 * Otherwise, creates a fresh enrollment as usual.
 */

import { childClash, clashAnswer } from '@/lib/schedule/clash'
import { placeInQueue } from '@/lib/waiting/engine'
import { canSeeGroup, canSeeStudent } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { generateMissingCycleInvoices } from '@/lib/groups/generate-invoices'
import { errors, createdResponse, errorResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { groupSeats, queuePosition, seatKeptFor, waitForGroup, withSeatLock } from '@/lib/groups/capacity'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import type { Role } from '@prisma/client'

const bodySchema = z.object({
  studentId: z.string().min(1),
  /** Group is full: add anyway (needs group_capacity:approve) */
  override: z.boolean().optional(),
  /** Group is full: put the student on this group's waiting list instead */
  waitlist: z.boolean().optional(),
  /** S2671: a manager goes on although the child has another session at this time */
  goAhead: z.boolean().optional(),
})

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  // owner 15/12: adding / bringing back a student needs only group_students:create (the secretary has it); editing the group stays class_sections:update
  const denied = requirePermission(role, 'group_students', 'create') && requirePermission(role, 'class_sections', 'update')
  if (denied) return denied

  const { id } = await params
  const group = await prisma.classSection.findUnique({ where: { id }, select: { campusId: true, levelId: true, status: true, isActive: true, cancelledAt: true, level: { select: { subjectId: true } } } })
  if (!group) return errors.notFound('Group')
  // hunt 18/12: a finished / cancelled group takes nobody (a stale tab used to enrol + bill into a closed month)
  if (group.status !== 'ACTIVE' || !group.isActive || group.cancelledAt) return errorResponse('GROUP_CLOSED', 'This group is finished or cancelled: choose its next group · الجروب ده خلص أو اتلغى: اختار الجروب اللي بعده', 409)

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
  // hunt 18/12: the student must be one this person may see (a student id of another branch was enrolled + billed here)
  if (!(await canSeeStudent(session.user, parsed.data.studentId))) return errors.forbidden('This student is not in your places · الطالب ده مش في أماكنك')

  const existing = await prisma.studentEnrollment.findFirst({
    where: { studentId: parsed.data.studentId, classSectionId: id },
  })

  if (existing?.status === 'ACTIVE') return errors.conflict('This student is already in the group')
  const clash = await clashAnswer({ id: session.user.id, role }, await childClash(parsed.data.studentId, id), parsed.data.goAhead, { entityType: 'ClassSection', entityId: id, more: { studentId: parsed.data.studentId } })
  if (clash) return clash

  // Capacity (phase A): a full group refuses unless "add anyway" (permission) or "wait".
  // X07: the check and the insert run together under the group's seat lock (two families, one last seat)
  const seatResult = await withSeatLock(id, async () => {
  const seats = await groupSeats(id)
  // 14/12: a seat kept for this child (an offer waiting for his answer) is his seat
  if (seats.full && !(seats.max != null && seats.count <= seats.max && (await seatKeptFor(parsed.data.studentId, id)))) {
    if (parsed.data.waitlist) {
      const w = await waitForGroup(parsed.data.studentId, id, session.user.id)
      return { response: createdResponse({ waitlisted: true, entryId: w.id, position: await queuePosition(w.id) }, 'The group is full: the student is on its waiting list') }
    }
    if (!parsed.data.override) {
      return { response: errorResponse('GROUP_FULL', `This group is full (${seats.count}/${seats.max}). Put the student on its waiting list, choose another group, or add anyway.`, 409) }
    }
    if (!checkPermission(role, 'group_capacity', 'approve')) {
      return { response: errors.forbidden('Only someone with the “Group capacity” permission can add a student to a full group') }
    }
  }

  let enrollment
  if (existing) {
    enrollment = await prisma.studentEnrollment.update({
      where: { id: existing.id },
      data: { status: 'ACTIVE', withdrawalReason: null },
    })
  } else {
    const activeYear = await getActiveAcademicYear()
    if (!activeYear) return { response: errors.conflict('No active academic year is set') }
    enrollment = await prisma.studentEnrollment.create({
      data: {
        studentId: parsed.data.studentId,
        academicYearId: activeYear.id,
        classSectionId: id,
        // hunt 18/12: the registration number (like bookings) — a random 4 digits could clash with the unique key → 500
        rollNumber: ((await prisma.student.findUnique({ where: { id: parsed.data.studentId }, select: { registrationNumber: true } }))?.registrationNumber ?? String(Date.now())).replace(/\//g, '-'),
      },
    })
  }
  return { enrollment }
  })
  if ('response' in seatResult) return seatResult.response
  const enrollment = seatResult.enrollment

  // Waiting list: a wish for this group's course (same level, or level not
  // decided yet) is now fulfilled. Must never break adding the student.
  if (group.level) {
    try {
      await placeInQueue({ studentId: parsed.data.studentId, subjectId: group.level.subjectId, levelId: group.levelId, groupId: id, userId: session.user.id })
    } catch (err) {
      console.error('[WAITING_LIST_MARK_PLACED]', err)
    }
  }

  // Bill the student for the group's current cycle right away (idempotent:
  // skipped if they already have that invoice). Done here so EVERY way of
  // adding a student bills them — the Waiting List "Add to group" did not.
  let billing: { generated: number; skipped: number } | null = null
  try {
    billing = await generateMissingCycleInvoices(id, session.user.id, parsed.data.studentId)
  } catch (err) {
    console.error('[GROUP_ADD_STUDENT_INVOICE]', err)
  }

  // six phases E: an "after payment" group keeps the seat; the student joins when paid (or staff open it on the group page)
  let awaitingPayment = false
  try {
    awaitingPayment = await (await import('@/lib/groups/entry')).holdUntilPaid(parsed.data.studentId, id)
  } catch (err) {
    console.error('[GROUP_ADD_STUDENT_HOLD]', err)
  }

  try { await (await import('@/lib/groups/start')).checkReady(id) } catch (err) { console.error('[GROUP_ADD_STUDENT_READY]', err) }

  // 2026-10-24: tell the family about holidays announced before the student joined
  const { notifyJoinerHolidays } = await import('@/lib/notifications/session-events')
  await notifyJoinerHolidays(parsed.data.studentId, id)

  return createdResponse({ ...enrollment, billing, awaitingPayment }, existing ? 'Student re-added — previous history restored' : 'Student added')
}
