/**
 * N3: the family side of Nova Daily. GET = the parent's children with their state + the plans on sale.
 * POST { act: 'trial' | 'buy', studentId? | memberId?, plan? } — the parent only (10 an hour); buying makes a normal invoice.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { rateLimit, HOUR } from '@/lib/rate-limit-db'
import { buy, familyOffer, parentOf, SalesError, startTrial } from '@/lib/daily/sales'
import { PLAN_KEYS, type PlanKey } from '@/lib/daily/sales-rules'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  const p = await parentOf(session.user.id)
  if (!p) return errors.forbidden()
  return successResponse(await familyOffer(p))
}

async function POST_(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const p = await parentOf(session.user.id)
  if (!p) return errors.forbidden()
  if (!(await rateLimit(`daily-sub:${p.guardianId}`, 10, HOUR)).ok) return errorResponse('RATE_LIMITED', 'Too many tries · محاولات كتير', 429)
  const b = await req.json().catch(() => ({})) as { act?: string; studentId?: string; memberId?: string; plan?: string }
  const ref = { studentId: b.studentId ? String(b.studentId) : null, memberId: b.memberId ? String(b.memberId) : null }
  if (!ref.studentId && !ref.memberId) return errors.badRequest('Choose a child · اختار الطفل')
  try {
    if (b.act === 'trial') return successResponse(await startTrial(p, ref))
    if (b.act === 'buy') {
      if (!PLAN_KEYS.includes(b.plan as PlanKey)) return errors.badRequest('Choose a plan · اختار الباقة')
      return successResponse(await buy(p, ref, b.plan as PlanKey))
    }
    return errors.badRequest('Unknown action · طلب مش معروف')
  } catch (e) {
    if (e instanceof SalesError) return errorResponse(e.code, e.message, e.status)
    throw e
  }
}
export const POST = withOnce(withMonthLock(POST_), async ({ user, body }) => {
  const p = await parentOf(user.id)
  return !!p && (await (await import('@/lib/accounts/engine')).familyOf(p.guardianId)).some((k) => (!!body?.studentId && k.studentId === body.studentId) || (!!body?.memberId && k.memberId === body.memberId))
})
