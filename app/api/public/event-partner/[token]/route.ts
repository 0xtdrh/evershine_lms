/** S1250: a new event partner fills its own file from the link we sent (no sign-in, one use, rate-limited). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { fail } from '@/lib/events/http'
import { fillInvite, publicInvite } from '@/lib/events/partner-desk'

type P = { params: Promise<{ token: string }> }
export async function GET(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`event-partner:ip:${requestIp(req)}`, 60, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return successResponse(await publicInvite((await params).token)) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`event-partner-send:ip:${requestIp(req)}`, 10, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return successResponse(await fillInvite((await params).token, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
