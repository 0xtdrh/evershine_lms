/** «Add to my calendar» (.ics) for a published event: one entry per day. */
import { NextRequest, NextResponse } from 'next/server'
import { errors } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { publicEvent } from '@/lib/events/engine'
import { icsFor } from '@/lib/events/rules'
import { fail } from '@/lib/events/http'

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const limited = await rateLimit(`event-ics:ip:${requestIp(req)}`, 120, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try {
    const e = await publicEvent((await params).slug, { calendar: true })
    if (e.status === 'CANCELLED') return errors.notFound('Event')
    const body = icsFor({ slug: e.slug, title: e.title.ar || e.title.en, place: e.inviteOnly ? '' : [e.place.name, e.place.address].filter(Boolean).join(' — '), days: e.days })
    return new NextResponse(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${e.slug}.ics"` } })
  } catch (e) { return fail(e) }
}
