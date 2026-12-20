/** A photo of a past event chosen for this event's page. The family's consent is checked again every time. Rate-limited per IP. */
import { NextRequest } from 'next/server'
import { errors } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { publicPhoto } from '@/lib/events/marketing'

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string; n: string }> }) {
  const limited = await rateLimit(`event-photo:ip:${requestIp(req)}`, 600, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const { slug, n } = await params
  return publicPhoto(slug, /^\d{1,2}$/.test(n) ? Number(n) : -1)
}
