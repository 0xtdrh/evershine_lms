/**
 * PATCH /api/groups/[id]/instructor-pay
 * Body: { fixedAmount?, percentOfStudentPayment?, perSessionAmount? } — any
 * combination, each nullable to clear it. Sets a pay rule specific to THIS
 * group for its current instructor, overriding their teacher-level default.
 * Requires an instructor to already be assigned (via /instructor).
 */

import { canSeeGroup } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import type { Role } from '@prisma/client'
import { findGroupInstructorOffering } from '@/lib/groups/instructor'

const bodySchema = z.object({
  fixedAmount: z.number().min(0).max(1_000_000).optional().nullable(),
  percentOfStudentPayment: z.number().min(0).max(100).optional().nullable(),
  perSessionAmount: z.number().min(0).max(1_000_000).optional().nullable(),
  // a02 M1 batch 6: online parts (empty = the amount above)
  onlineFixedAmount: z.number().min(0).max(1_000_000).optional().nullable(),
  onlinePercent: z.number().min(0).max(100).optional().nullable(),
  onlinePerSessionAmount: z.number().min(0).max(1_000_000).optional().nullable(),
})

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'fees', 'update') ?? requirePermission(role, 'salaries', 'update')
  if (denied) return denied

  const { id } = await params
  const group = await prisma.classSection.findUnique({ where: { id }, select: { campusId: true } })
  if (!group) return errors.notFound('Group')

  // M0: the group's place (or a single group given to this person)
  if (!(await canSeeGroup(session.user, id))) return errors.forbidden()

  const activeYear = await getActiveAcademicYear()
  if (!activeYear) return errors.conflict('No active academic year is set')

  const offering = await findGroupInstructorOffering(id, activeYear.id)
  if (!offering?.teacherId) return errors.conflict('Assign an instructor to this group first')

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const updated = await prisma.subjectOffering.update({
    where: { id: offering.id },
    data: {
      ...(parsed.data.fixedAmount !== undefined && { overrideFixedAmount: parsed.data.fixedAmount }),
      ...(parsed.data.percentOfStudentPayment !== undefined && { overridePercentOfStudentPayment: parsed.data.percentOfStudentPayment }),
      ...(parsed.data.perSessionAmount !== undefined && { overridePerSessionAmount: parsed.data.perSessionAmount }),
      ...(parsed.data.onlineFixedAmount !== undefined && { overrideOnlineFixedAmount: parsed.data.onlineFixedAmount }),
      ...(parsed.data.onlinePercent !== undefined && { overrideOnlinePercent: parsed.data.onlinePercent }),
      ...(parsed.data.onlinePerSessionAmount !== undefined && { overrideOnlinePerSessionAmount: parsed.data.onlinePerSessionAmount }),
    },
  })

  return successResponse(updated)
}
