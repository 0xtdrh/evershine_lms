/** 6-1-ب registration routes: who is asking (visitor / family / staff desk) and the error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { guardianOfUser, AccountError } from '@/lib/accounts/engine'
import { accountError } from '@/lib/accounts/http'
import { BookingError } from '@/lib/bookings/engine'
import { RegisterError } from './engine'

export type Who =
  | { kind: 'FAMILY'; guardianId: string; partnerId: string | null; userId: string }
  | { kind: 'STAFF'; userId: string; role: string }

/** A signed-in family, or staff allowed to make family accounts (the branch desk). */
export async function who(): Promise<{ error: NextResponse | null; who: Who | null }> {
  const s = await auth()
  if (!s?.user) return { error: errors.unauthorized(), who: null }
  const role = s.user.role as string
  if (role === 'PARENT' || role === 'GUARDIAN') {
    const g = await guardianOfUser(s.user.id)
    if (!g) return { error: errors.forbidden('No family account · مفيش حساب عيلة'), who: null }
    return { error: null, who: { kind: 'FAMILY', guardianId: g.id, partnerId: g.partnerId ?? null, userId: s.user.id } }
  }
  if (!checkPermission(role as never, 'family_accounts', 'create')) return { error: errors.forbidden(), who: null }
  return { error: null, who: { kind: 'STAFF', userId: s.user.id, role } }
}

export function fail(e: unknown): NextResponse {
  if (e instanceof RegisterError || e instanceof BookingError) return errorResponse(e.code, e.message, e.status)
  if (e instanceof AccountError) return accountError(e)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[REGISTER]', e)
  return errors.internal()
}
