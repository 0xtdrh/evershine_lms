import { offeringClash } from '@/lib/schedule/offering-clash'
import { keepLeavingRules } from '@/lib/teachers/leaving-rule'
import { tellInstructors } from '@/lib/groups/instructor-changed'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { updateSubjectOfferingSchema } from '@/lib/validation/academic'
import type { Role } from '@prisma/client'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  
  const denied = requirePermission(session.user.role as Role, 'subject_offerings', 'update')
  if (denied) return denied

  const { id } = await params
  
  const existing = await prisma.subjectOffering.findUnique({ where: { id } })
  if (!existing) return errors.notFound('Subject Offering')

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }

  const parsed = updateSubjectOfferingSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  // S2630: the same check as the group page (his hours, his other sessions)
  const stop = await offeringClash(session.user, parsed.data.teacherId !== existing.teacherId ? parsed.data.teacherId : null, existing.classSectionId, (body as { goAhead?: boolean }).goAhead)
  if (stop) return stop

  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.teacherId !== undefined) await keepLeavingRules(tx, { id }, parsed.data.teacherId ?? null, session.user.id)
    const res = await tx.subjectOffering.update({
      where: { id },
      data: parsed.data,
    })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'SubjectOffering',
        entityId: id,
        changes: parsed.data,
      },
    })

    return res
  })

  // S2589: this screen changes a group's instructor too, and told nobody
  if (parsed.data.teacherId !== undefined) await tellInstructors(existing.classSectionId, existing.teacherId, parsed.data.teacherId ?? null, session.user.id)

  return successResponse(updated, 'Subject offering updated successfully')
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  
  const denied = requirePermission(session.user.role as Role, 'subject_offerings', 'delete')
  if (denied) return denied

  const { id } = await params
  
  const existing = await prisma.subjectOffering.findUnique({ where: { id } })
  if (!existing) return errors.notFound('Subject Offering')

  await prisma.$transaction(async (tx) => {
    // Delete related timetable slots and enrollments safely
    await tx.timetableSlot.deleteMany({ where: { subjectOfferingId: id } })
    await tx.subjectEnrollment.deleteMany({ where: { subjectOfferingId: id } })
    
    await keepLeavingRules(tx, { id }, null, session.user.id)
    await tx.subjectOffering.delete({ where: { id } })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'DELETE',
        entityType: 'SubjectOffering',
        entityId: id,
      },
    })
  })

  return successResponse({ id }, 'Subject offering deleted successfully')
}
