/** S144 community routes: who is asking and the error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { errorResponse, errors } from '@/lib/api-response'
import { CommunityError } from './engine'

export async function signedIn() {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  return { error: null, user: { id: session.user.id as string, role: session.user.role as string } }
}

const STATUS: Record<CommunityError['code'], number> = { NOT_FOUND: 404, INVALID: 400, FORBIDDEN: 403, LIMIT: 429, CLOSED: 409 }
export function fail(e: unknown): NextResponse {
  if (e instanceof CommunityError) return errorResponse(e.code, e.message, STATUS[e.code])
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[COMMUNITY]', e)
  return errors.internal()
}
