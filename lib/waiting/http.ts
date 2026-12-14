/** Waiting list — the shell of the desk's queue routes: signed in, the permission, and a WaitingError as its own answer. */
import type { Role } from '@prisma/client'
import { errorResponse, errors } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import type { AcademicResource } from '@/lib/rbac'
import { WaitingError } from './offers'

export async function desk(run: (user: { id: string; role: string }) => Promise<Response>, also?: [AcademicResource, 'create' | 'update']) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  for (const [resource, action] of [['waiting_list', 'update'] as const, ...(also ? [also] : [])]) {
    const denied = requirePermission(session.user.role as Role, resource, action)
    if (denied) return denied
  }
  try {
    return await run(session.user)
  } catch (e) {
    if (e instanceof WaitingError) return errorResponse(e.code, e.message, e.status)
    console.error('[WAITING_DESK]', e)
    return errors.internal()
  }
}
