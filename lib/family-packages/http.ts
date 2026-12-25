/** Shared by /api/family-packages* and /api/makeup* (permission + known errors → a clear answer). */
import type { Role } from '@prisma/client'
import { errorResponse, errors } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { canSeeGroup, canSeeStudent } from '@/lib/places/server'
import { MakeupError } from '@/lib/makeup/engine'
import { PackageError } from './engine'

type Action = 'read' | 'create' | 'update' | 'delete' | 'approve'
export async function gate(action: Action, on?: { studentId?: string; groupId?: string }, resource: 'family_packages' | 'makeup_sessions' = 'family_packages') {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const denied = requirePermission(session.user.role as Role, resource, action)
  if (denied) return { error: denied }
  const user = { id: session.user.id, role: session.user.role as string }
  if (on?.studentId && !(await canSeeStudent(user, on.studentId))) return { error: errors.forbidden() }
  if (on?.groupId && !(await canSeeGroup(user, on.groupId))) return { error: errors.forbidden() }
  return { user }
}
export function failure(e: unknown) {
  if (e instanceof PackageError || e instanceof MakeupError) return errorResponse(e.code, e.message, e.status)
  console.error('[FAMILY_PACKAGES]', e)
  return errors.internal()
}
