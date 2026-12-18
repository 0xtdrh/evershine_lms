/** «Add to my calendar» (.ics) for a published event: one entry per day. */
import { NextRequest, NextResponse } from 'next/server'
import { errors } from '@/lib/api-response'
import { publicEvent } from '@/lib/events/engine'
import { icsFor } from '@/lib/events/rules'
import { fail } from '@/lib/events/http'

export async function GET(_: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const e = await publicEvent((await params).slug, { calendar: true })
    if (e.status === 'CANCELLED') return errors.notFound('Event')
    const body = icsFor({ slug: e.slug, title: e.title.ar || e.title.en, place: [e.place.name, e.place.address].filter(Boolean).join(' — '), days: e.days })
    return new NextResponse(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${e.slug}.ics"` } })
  } catch (e) { return fail(e) }
}
