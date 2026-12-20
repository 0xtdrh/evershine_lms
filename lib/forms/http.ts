/** 6-1: the forms routes — one place for the permission check and the error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, type Action } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { FormError } from './engine'

export async function staff(action: Action) {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  const role = session.user.role as string
  if (!checkPermission(role as never, 'forms', action)) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id as string, role } }
}

export function fail(e: unknown): NextResponse {
  if (e instanceof FormError) {
    const status = e.code === 'NOT_FOUND' ? 404 : e.code === 'SIGN_IN' ? 401 : e.code === 'FORBIDDEN' ? 403 : e.code === 'DUPLICATE' || e.code === 'CLOSED' || e.code === 'STATE' || e.code === 'EVENT' ? 409 : 400
    const details = e.details && typeof e.details === 'object' ? Object.entries(e.details as Record<string, string>).map(([field, message]) => ({ field, message })) : undefined
    return errorResponse(e.code, e.message, status, details)
  }
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[FORMS]', e)
  return errors.internal()
}
