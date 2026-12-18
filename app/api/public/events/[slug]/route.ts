/** The public event page data (/e/<slug>): no sign-in; a draft is never shown, except ?preview=1 to staff with events:read (S1259). Rate-limited per IP. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { eventFor, publicEvent } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const limited = await rateLimit(`event-page:ip:${requestIp(req)}`, 300, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  // the preview is for staff who can open this event (their places / their team), never anyone with events:read
  let preview = false
  if (req.nextUrl.searchParams.get('preview') === '1') {
    const s = await staff('read')
    if (!s.error) {
      const { prisma } = await import('@/lib/prisma')
      const row = await prisma.event.findUnique({ where: { slug: (await params).slug }, select: { id: true } })
      preview = !!row && (await eventFor(s.user!, row.id).then(() => true, () => false))
    }
  }
  try { return successResponse(await publicEvent((await params).slug, { preview })) } catch (e) { return fail(e) }
}
