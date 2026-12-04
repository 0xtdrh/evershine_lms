/** Shared bits of the staff routes (piece أ): who may look (users:read) / act (account_management:update), errors → responses. */
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import type { Role } from '@prisma/client'
import { StaffError } from './engine'

export async function staffGate(kind: 'read' | 'act') {
  const s = await auth()
  if (!s?.user) return { err: errors.unauthorized(), user: null }
  const role = s.user.role as Role
  const ok = kind === 'read' ? checkPermission(role, 'users', 'read') : checkPermission(role, 'account_management', 'update')
  if (!ok) return { err: errors.forbidden(), user: null }
  return { err: null, user: { id: s.user.id as string, role: role as string } }
}

export function staffFail(e: unknown) {
  if (e instanceof StaffError) return errorResponse(e.code, e.message, e.status)
  console.error('[STAFF]', e)
  return errors.internal()
}
