/** S547: the incident routes — who is asking, and the errors in the reader's words. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { IncidentError } from './engine'

/** Whoever may report; what each one sees is decided in the engine. */
export async function reporter() {
  const session = await auth()
  if (!session?.user?.id) return { error: errors.unauthorized(), user: null }
  const role = String(session.user.role)
  if (!checkPermission(role as never, 'incidents', 'create') && !checkPermission(role as never, 'incidents', 'read')) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id as string, role } }
}

export function failed(e: unknown): NextResponse {
  if (e instanceof IncidentError) return errorResponse(e.code, e.message, e.status, e.openId ? [{ field: 'id', message: e.openId }] : undefined)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[INCIDENTS]', e)
  return errors.internal()
}
