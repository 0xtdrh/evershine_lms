/**
 * POST /api/students/[id]/fees/grace { reason } — S963 (owner 14/12): staff open the lessons for a week although the platform
 * fee is unpaid. Front desk once per fee; a manager / accounts (fees:update) again. Logged, and the family is told.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeStudent } from '@/lib/places/server'
import { FeeError } from '@/lib/fees-extra/engine'
import { giveGrace } from '@/lib/fees-extra/lock'

export const dynamic = 'force-dynamic'
const schema = z.object({ reason: z.string().trim().min(3, 'Write the reason · اكتب السبب').max(300) })

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  const { id } = await params
  if (!role || !checkPermission(role, 'fees', 'create') || !(await canSeeStudent(session.user, id))) return errors.forbidden()
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    return successResponse(await giveGrace(session.user, id, parsed.data.reason as string, checkPermission(role, 'fees', 'update')))
  } catch (e) {
    if (e instanceof FeeError) return errors.badRequest(e.message)
    throw e
  }
}
