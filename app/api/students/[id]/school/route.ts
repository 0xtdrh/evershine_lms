/**
 * 9-ج: PUT { schoolId? | newName?, grade? } — a student's school. Staff (students:update, the student's place) may add a new
 * school by name; the parent picks from the list, and a name not on it is kept as text for staff to add.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { canSeeStudent } from '@/lib/places/server'
import { assertGuardianAccessToStudent } from '@/lib/academic/guardian'
import { setStudentSchool } from '@/lib/schools/engine'

const schema = z.object({ schoolId: z.string().min(1).nullable().optional(), newName: z.string().trim().max(160).optional().nullable(), newCity: z.string().trim().max(80).optional().nullable(), grade: z.string().trim().max(80).optional().nullable() })

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id } = await params
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const role = session.user.role
  let byStaff = false
  if (role === 'PARENT' || role === 'GUARDIAN') {
    if (!(await assertGuardianAccessToStudent(session.user.id, id))) return errors.forbidden()
  } else {
    if (!checkPermission(role as Role, 'students', 'update') || !(await canSeeStudent(session.user, id))) return errors.forbidden()
    byStaff = true
  }
  const r = await setStudentSchool(id, p.data as never, byStaff)
  if (!r.ok) return r.status === 404 ? errors.notFound('School') : errors.badRequest(r.message ?? '')
  return successResponse(r.value)
}
