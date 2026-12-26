/** 2-هـ (S2747): GET what this student needs now + the facts from the other screens (the team that talks to families: students:read + contact_logs:read, and his place). */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { canSeeStudent } from '@/lib/places/server'
import { studentNow } from '@/lib/students/now-engine'

export const dynamic = 'force-dynamic'
export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role, denied = requirePermission(role, 'students', 'read') ?? requirePermission(role, 'contact_logs', 'read')
  if (denied) return denied
  const { id } = await params
  if (!(await canSeeStudent(session.user, id))) return errors.forbidden()
  try { return successResponse(await studentNow(role, id)) } catch (e) { console.error('[student now]', e); return errors.internal() }
}
