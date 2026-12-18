/** The public event page data (/e/<slug>): no sign-in; a draft is never shown. Rate-limited per IP. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { publicEvent } from '@/lib/events/engine'
import { fail } from '@/lib/events/http'

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const limited = await rateLimit(`event-page:ip:${requestIp(req)}`, 300, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return successResponse(await publicEvent((await params).slug)) } catch (e) { return fail(e) }
}
