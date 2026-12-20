/** S1287 routes: the permission check + the error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, type Action } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { TrialError } from './engine'

export async function who(action: Action) {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  const role = session.user.role as string
  if (!checkPermission(role as never, 'trial_lessons', action)) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id as string, role } }
}

export function fail(e: unknown): NextResponse {
  if (e instanceof TrialError) return errorResponse(e.code, e.message, e.status)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[TRIALS]', e)
  return errors.internal()
}
