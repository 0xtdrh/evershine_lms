/**
 * POST /api/student-enrollments/[id]/reinstate
 * Restores a WITHDRAWN enrollment to ACTIVE, reusing the same enrollment
 * row — so its attendance and grading history (tied to this
 * studentEnrollmentId) stays correctly linked when the student comes back,
 * instead of starting fresh under a brand-new enrollment.
 */

import { canSeeGroup } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import type { Role } from '@prisma/client'
import { checkPermission } from '@/lib/rbac'
import { groupSeats } from '@/lib/groups/capacity'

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
  const enrollment = await prisma.studentEnrollment.findUnique({
    where: { id },
    include: { classSection: { select: { campusId: true, status: true } } },
  })
  if (!enrollment) return errors.notFound('Enrollment')

  if (!(await canSeeGroup(session.user, enrollment.classSectionId))) return errors.forbidden('This group is in a place you do not work in · الجروب ده في مكان إنت مش شغال فيه')

  if (enrollment.status !== 'WITHDRAWN') {
    return errors.conflict('This enrollment is not withdrawn, so there is nothing to reinstate')
  }

  // S957 (owner 15/12): «bring him back» only while the group still runs, never for a child moved to another group,
  // and never over the group's limit (a manager may pass the limit, like adding a student)
  if (enrollment.classSection.status !== 'ACTIVE') {
    return errorResponse('GROUP_ENDED', 'This group has finished: add the student to a running group instead · الجروب ده خلص: ضيف الطالب لجروب شغال', 409)
  }
  if (enrollment.withdrawalReason === 'TRANSFERRED') {
    return errorResponse('TRANSFERRED', 'This student was moved to another group: move him back from «Move to another group» · الطالب ده اتنقل لجروب تاني: رجّعه من «نقل لجروب تاني»', 409)
  }
  const body = (await request.json().catch(() => ({}))) as { override?: boolean }
  // hunt 18/12: the seat check and the return run one at a time per group (two returns at once overfilled the last seat)
  const { withSeatLock } = await import('@/lib/groups/capacity')
  return withSeatLock(enrollment.classSectionId, async () => {
    const seats = await groupSeats(enrollment.classSectionId)
    if (seats.full && !(body.override && checkPermission(role, 'group_capacity', 'approve'))) {
      return errorResponse('GROUP_FULL', `The group is full (${seats.count}/${seats.max}) · الجروب كامل (${seats.count}/${seats.max})`, 409)
    }
    const upd = await prisma.studentEnrollment.updateMany({ where: { id, status: 'WITHDRAWN' }, data: { status: 'ACTIVE', withdrawalReason: null } })
    if (upd.count !== 1) return errors.conflict('This enrollment was already changed · التسجيل ده اتغيّر خلاص')
    return successResponse(await prisma.studentEnrollment.findUnique({ where: { id } }))
  })
}
