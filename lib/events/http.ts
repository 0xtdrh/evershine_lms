/** Events batch 1 — one place for the routes' permission check and error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, type Action } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { EventsError } from './engine'

export async function staff(action: Action) {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  const role = session.user.role as string
  if (!checkPermission(role as never, 'events', action)) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id as string, role } }
}

/** The signed-in family (parent / guardian / an adult learning by himself with a family account). */
export async function family() {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null, guardianId: null }
  const g = await (await import('./engine')).familyGuardian(session.user.id as string)
  if (!g) return { error: errors.forbidden(), user: null, guardianId: null }
  return { error: null, user: { id: session.user.id as string, role: session.user.role as string }, guardianId: g.id }
}

export function fail(e: unknown): NextResponse {
  if (e instanceof EventsError) return errorResponse(e.code, e.message, e.status)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  const code = (e as { code?: string })?.code
  if (code === 'ACCOUNT_EXISTS' || code === 'TOO_MANY' || code === 'TOO_YOUNG' || code === 'EMAIL_USED') return errorResponse(code, (e as Error).message, 409)
  console.error('[EVENTS]', e)
  return errors.internal()
}
