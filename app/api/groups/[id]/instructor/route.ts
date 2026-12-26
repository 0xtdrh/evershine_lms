/**
 * POST /api/groups/[id]/instructor
 * Body: { teacherId: string | null }
 *
 * Assigns/changes/unassigns the group's instructor. Wraps the existing
 * SubjectOffering (classSection + course + academic year + teacher) — a
 * group's course must already be set (via its level). If an offering for
 * this group/course/year already exists, its teacherId is updated; otherwise
 * a new one is created.
 */

import { keepLeavingRules } from '@/lib/teachers/leaving-rule'
import { canSeeGroup } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { checkTeacherForGroup } from '@/lib/teachers/availability'
import { INSTRUCTOR_BUSY, withInstructor } from '@/lib/teachers/instructor-lock'
import { bodyTeacherRefusal } from '@/lib/partners/body-teacher-engine'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { tellInstructors } from '@/lib/groups/instructor-changed'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import type { Role } from '@prisma/client'

const bodySchema = z.object({ teacherId: z.string().min(1).nullable(), /** a02 batch 4: Super Admin goes ahead against working hours */ force: z.boolean().optional() })

/** S2626: the check that he is free and the save are one step, also against a One-to-One booked at the same moment. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const teacherId = (await request.clone().json().catch(() => null) as { teacherId?: unknown } | null)?.teacherId
  return typeof teacherId === 'string' && teacherId ? withInstructor(teacherId, () => POST_(request, ctx), () => errorResponse('BUSY', INSTRUCTOR_BUSY, 409)) : POST_(request, ctx)
}

async function POST_(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'subject_offerings', 'update')
  if (denied) return denied

  const { id } = await params
  const group = await prisma.classSection.findUnique({ where: { id }, include: { level: true } })
  if (!group) return errors.notFound('Group')
  // hunt 18/12: a finished / cancelled group keeps its instructor (changing it would move that month's pay to someone else)
  if (group.status !== 'ACTIVE' || group.cancelledAt) return errorResponse('GROUP_CLOSED', 'This group is finished or cancelled · الجروب ده خلص أو اتلغى', 409)

  // M0: the group's place (or a single group given to this person)
  if (!(await canSeeGroup(session.user, id))) return errors.forbidden()

  if (!group.level) {
    return errors.conflict('This group has no course/level assigned yet — set one before assigning an instructor')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  if (parsed.data.teacherId) {
    const teacher = await prisma.teacher.findUnique({ where: { id: parsed.data.teacherId }, select: { id: true, isActive: true } })
    if (!teacher) return errors.notFound('Teacher')
    if (!teacher.isActive) return errorResponse('TEACHER_STOPPED', 'This instructor is stopped · المدرب ده موقوف', 409) // hunt 18/12
    // schools part و: the body's own instructor — her body's groups only, with a qualification for the level (never forced)
    const bodyProblem = await bodyTeacherRefusal(parsed.data.teacherId, group.campusId, group.levelId)
    if (bodyProblem) return errorResponse('BODY_TEACHER', bodyProblem, 409)
    // a02 batch 4: his working hours, his other sessions, not two branches the same day (Super Admin may force; logged)
    const problem = await checkTeacherForGroup(parsed.data.teacherId, group)
    if (problem) {
      if (!(parsed.data.force && role === 'SUPER_ADMIN')) return errorResponse('TEACHER_PROBLEM', problem, 409)
      await prisma.auditLog.create({ data: { userId: session.user.id, action: 'FORCE_TEACHER', entityType: 'ClassSection', entityId: id, changes: { teacherId: parsed.data.teacherId, problem } } }).catch(() => undefined)
    }
  }

  const activeYear = await getActiveAcademicYear()
  if (!activeYear) return errors.conflict('No active academic year is set')

  const existingOffering = await prisma.subjectOffering.findFirst({
    where: { classSectionId: id, subjectId: group.level.subjectId, academicYearId: activeYear.id },
  })

  const offering = existingOffering
    ? await prisma.$transaction(async (tx) => {
        await keepLeavingRules(tx, { id: existingOffering.id }, parsed.data.teacherId, session.user.id)
        return tx.subjectOffering.update({ where: { id: existingOffering.id }, data: { teacherId: parsed.data.teacherId } })
      })
    : await prisma.subjectOffering.create({
        data: {
          academicYearId: activeYear.id,
          classSectionId: id,
          subjectId: group.level.subjectId,
          teacherId: parsed.data.teacherId,
        },
      })

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: existingOffering ? 'UPDATE' : 'CREATE',
      entityType: 'SubjectOffering',
      entityId: offering.id,
      changes: { teacherId: parsed.data.teacherId, viaGroupInstructorAssign: true },
    },
  })

  await tellInstructors(id, existingOffering?.teacherId ?? null, parsed.data.teacherId, session.user.id)

  return successResponse(offering)
}
