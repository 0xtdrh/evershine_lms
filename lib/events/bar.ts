/**
 * Events batch 3 (S1298) — the «now» strip of the next event: made by itself N days before, for a family with a child it suits
 * (or a visitor of our public pages when the event is on the website), with a countdown; gone once the family booked, closed it,
 * or the seats ended. Never a price. It rides on «المهم دلوقتي» (lib/spotlight/engine.ts) with the id ev:<eventId>.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { dayLine, familyEvents, familyGuardian, firstDay, takenSeats } from './engine'
import { marketingSettings } from './marketing'
import { addDays, marketingOf, seatsLine } from './marketing-rules'
import { bookingOpen, seatsLeft, startsAt } from './rules'

export const BAR_ID = /^ev:([a-z0-9]{10,36})$/
export async function eventSpot(userId: string | null, viewer: string | null) {
  const s = await marketingSettings()
  const today = cairoToday()
  const rows = (await prisma.event.findMany({
    where: { status: 'PUBLISHED', inviteOnly: false, host: { is: null }, ...(userId ? { showPortal: true } : { showWebsite: true, audience: 'ANYONE' }), days: { some: { date: { gte: today, lte: addDays(today, s.barDays) } } } },
    include: { days: true }, take: 30,
  })).filter((e) => marketingOf(e.marketing).bar !== false && bookingOpen({ status: 'PUBLISHED' }, firstDay(e as never), new Date()))
    .sort((a, b) => startsAt(firstDay(a as never)).getTime() - startsAt(firstDay(b as never)).getTime())
  if (!rows.length) return null
  const closed = viewer ? new Set((await prisma.spotlightSeen.findMany({ where: { viewer, spotlightId: { in: rows.map((r) => `ev:${r.id}`) }, closedAt: { not: null } }, select: { spotlightId: true } })).map((x) => x.spotlightId)) : new Set<string>()
  let fit: Set<string> | null = null
  if (userId) {
    const g = await familyGuardian(userId)
    if (!g) return null
    const f = await familyEvents(g.id)
    const booked = new Set(f.bookings.filter((b) => b.status !== 'CANCELLED').map((b) => b.eventId))
    fit = new Set(f.events.filter((e) => !booked.has(e.id)).map((e) => e.id))
  }
  for (const e of rows) {
    if (closed.has(`ev:${e.id}`) || (fit && !fit.has(e.id))) continue
    const left = seatsLeft(e.maxSeats, await takenSeats(prisma, e.id))
    if (left === 0) continue
    const line = seatsLine(left, s.seatsAt, e.waitingList)
    return {
      id: `ev:${e.id}`, titleEn: e.titleEn, titleAr: e.titleAr, textEn: [dayLine(e, false), line?.en].filter(Boolean).join(' · '), textAr: [dayLine(e, true), line?.ar].filter(Boolean).join(' · '),
      emoji: '🎉', imageUrl: null, buttonEn: 'Book', buttonAr: 'احجز', href: userId ? '/dashboard/events' : `/e/${e.slug}`, countdownTo: startsAt(firstDay(e as never)), tone: line ? 'ROSE' : 'INDIGO', hideMode: 'CLICK', mandatory: false, formId: null,
    }
  }
  return null
}
