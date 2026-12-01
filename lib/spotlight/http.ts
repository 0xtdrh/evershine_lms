/** 6-3: the «important now» routes — the permission check and the error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, type Action } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { SpotlightError } from './engine'

export async function staff(action: Action) {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  const role = session.user.role as string
  if (!checkPermission(role as never, 'spotlight', action)) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id as string, role } }
}

export async function anyone() {
  const s = await auth().catch(() => null)
  return s?.user ? { id: s.user.id as string, role: s.user.role as string } : null
}

export function fail(e: unknown): NextResponse {
  if (e instanceof SpotlightError) return errorResponse(e.code, e.message, e.code === 'NOT_FOUND' ? 404 : 400)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[SPOTLIGHT]', e)
  return errors.internal()
}
