/** POST /api/guardian-portal/wallet/transfer { fromId, toId, amount } — a parent moves money between their children (phase B). */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { transferBetweenSiblings } from '@/lib/wallet/engine'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

async function POST_(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return errors.forbidden()
  let body: unknown
  try { body = await request.json() } catch { return errors.badRequest('Invalid JSON') }
  const parsed = z.object({ fromId: z.string().min(1), toId: z.string().min(1), amount: z.number().positive().max(10_000_000) }).safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const mine = new Set((await getChildrenForGuardianUser(session.user.id, 'MONEY')).map((c) => c.id))
  if (!mine.has(parsed.data.fromId!) || !mine.has(parsed.data.toId!)) return errors.forbidden()
  const r = await transferBetweenSiblings({ fromId: parsed.data.fromId!, toId: parsed.data.toId!, amount: parsed.data.amount!, userId: session.user.id })
  if ('message' in r) return errors.badRequest(r.message)
  return successResponse(r, 'Moved')
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withOnce(withMonthLock(POST_), async ({ user, body }) => ['PARENT', 'GUARDIAN'].includes(user.role) && (await getChildrenForGuardianUser(user.id, 'MONEY')).some((c) => c.id === body?.fromId))
