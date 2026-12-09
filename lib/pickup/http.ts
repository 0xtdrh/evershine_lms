/** S638 shared bits of the /api/pickup routes. Staff with the attendance permission, places-limited. Server-only. */
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { PickupError } from './engine'

export async function pickupStaff(action: 'read' | 'create') {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized() }
  const role = normalizeRole(session.user.role)
  if (!role || ['STUDENT', 'PARENT', 'GUARDIAN'].includes(role) || !checkPermission(role, 'attendance', action)) return { error: errors.forbidden() }
  return { user: { id: session.user.id, role: role as string } }
}

export function pickupError(e: unknown) {
  if (e instanceof PickupError) return errorResponse(e.code, e.message, e.status)
  throw e
}
