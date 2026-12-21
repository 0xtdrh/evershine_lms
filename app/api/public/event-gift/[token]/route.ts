/** S1403: a gift ticket's link. GET = what it is (public, no price, no mobile) · POST = the signed-in family takes it. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { fail, family } from '@/lib/events/http'
import { claimGift, giftByToken } from '@/lib/events/passes'

type P = { params: Promise<{ token: string }> }
export async function GET(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`event-gift:ip:${requestIp(req)}`, 60, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { const g = await giftByToken((await params).token.slice(0, 60)); return successResponse({ state: g.state, ...g.view }) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`event-gift-claim:ip:${requestIp(req)}`, 20, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const { error, guardianId } = await family()
  if (error) return error
  try { return successResponse(await claimGift((await params).token.slice(0, 60), guardianId!)) } catch (e) { return fail(e) }
}
