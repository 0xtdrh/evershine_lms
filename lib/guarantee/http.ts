/** 6-7 routes: the permission check and the error answers (guarantee + gift course). */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, type Action } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { RecordedError } from '@/lib/recorded/engine'
import { AccountError } from '@/lib/accounts/engine'
import { accountError } from '@/lib/accounts/http'
import { GuaranteeError } from './engine'

export async function staff(action: Action) {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  const role = session.user.role as string
  if (!checkPermission(role as never, 'guarantee', action)) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id as string, role } }
}

export function fail(e: unknown): NextResponse {
  if (e instanceof GuaranteeError) return errorResponse(e.code, e.message, e.status)
  if (e instanceof RecordedError) return errorResponse(e.code ?? 'INVALID', e.message, e.status)
  if (e instanceof AccountError) return accountError(e)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[GUARANTEE_GIFT]', e)
  return errors.internal()
}
