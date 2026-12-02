/** S141 work routes: who is asking (staff + instructors) and the error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { errorResponse, errors } from '@/lib/api-response'
import { WorkError, canUseWork } from './engine'

export async function worker() {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  const role = session.user.role as string
  if (!canUseWork(role)) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id as string, role } }
}

export function fail(e: unknown): NextResponse {
  if (e instanceof WorkError) return errorResponse(e.code, e.message, e.code === 'NOT_FOUND' ? 404 : e.code === 'FORBIDDEN' ? 403 : 400)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[WORK]', e)
  return errors.internal()
}
