/**
 * S1396 (owner 20/12): the report a sponsor / partner gets after the event — how many saw the page, booked and came, what came
 * through its own link, the families' rating and the words they let us show, its package's benefits, and (only when the team
 * ticks them) photos of children whose families agreed. Never a price, a mobile or a child's full name.
 */
import { prisma } from '@/lib/prisma'
import type { Who } from '@/lib/places/server'
import { EventsError, eventFor } from './engine'
import { sortDays } from './rules'
import { logosOf, partnerSettings, shareFacts } from './partners'
import { PARTNER_ROLE_NAME, packOf, rolesOf } from './partner-rules'
import { photosAllowed } from './guest-passport'

type Img = { publicId?: string; resourceType?: string }

export async function sponsorReport(user: Who, eventId: string, partnerId: string) {
  const e = await eventFor(user, eventId)
  const row = await prisma.eventPartner.findUnique({ where: { eventId_partnerId: { eventId, partnerId } } })
  if (!row) throw new EventsError('NOT_FOUND', 'This partner is not in the event · الشريك ده مش في الفعالية', 404)
  const [partner, logos, links, facts, bookings, children, ratings, words, people] = await Promise.all([
    prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, contactName: true, contactPhone: true } }),
    logosOf([partnerId]),
    prisma.eventLink.findMany({ where: { eventId }, select: { channel: true, views: true } }),
    shareFacts(eventId, partnerId, false),
    prisma.eventBooking.count({ where: { eventId, status: 'CONFIRMED' } }),
    prisma.eventAttendee.count({ where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED' } } }),
    prisma.eventBooking.aggregate({ where: { eventId, rating: { not: null } }, _avg: { rating: true }, _count: { rating: true } }),
    prisma.eventBooking.findMany({ where: { eventId, rating: { gte: 4 }, ratingNote: { not: null }, reviewOk: true, reviewShownAt: { not: null } }, take: 4, orderBy: { ratedAt: 'desc' }, select: { contactName: true, rating: true, ratingNote: true } }),
    prisma.eventAttendee.findMany({ where: { eventId, kind: 'CHILD', }, select: { id: true, photos: true, booking: { select: { photoConsent: true, termsAt: true } } }, take: 200 }),
  ])
  const photosOn = (await partnerSettings()).reportPhotos
  const photos = !photosOn ? [] : people.filter((a) => photosAllowed(e, a.booking))
    .flatMap((a) => ((a.photos as Img[] | null) ?? []).map((m, i) => (m?.publicId && m.resourceType === 'image' ? `${a.id}:${i}` : null)).filter((k): k is string => !!k))
    .slice(0, 12)
  const pack = packOf(row.pack)
  const days = sortDays(e.days)
  const place = e.campusId ? (await prisma.campus.findUnique({ where: { id: e.campusId }, select: { name: true } }))?.name ?? null : e.address ?? (e.placeKind === 'ONLINE' ? 'Online · أونلاين' : null)
  const round1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10)
  return {
    event: { id: e.id, title: { en: e.titleEn, ar: e.titleAr }, days: days.map((d) => ({ date: d.date, start: d.start, end: d.end })), place, status: e.status },
    partner: { id: partnerId, name: partner?.name ?? '—', contactName: partner?.contactName ?? null, phone: partner?.contactPhone ?? null, logo: logos.get(partnerId) ?? null,
      roles: rolesOf(row.roles).map((r) => ({ en: PARTNER_ROLE_NAME[r].en, ar: PARTNER_ROLE_NAME[r].ar })), logoShown: row.showLogo, pack: pack ? { name: { en: pack.en || pack.ar, ar: pack.ar }, benefits: pack.benefits } : null },
    numbers: {
      views: links.reduce((s, l) => s + l.views, 0), theirViews: links.filter((l) => l.channel.startsWith(`PARTNER:${partnerId}`)).reduce((s, l) => s + l.views, 0),
      bookings, children, came: facts.came, theirBooked: facts.booked, theirCame: facts.brought,
      rating: round1(ratings._avg.rating), rated: ratings._count.rating,
    },
    words: words.map((w) => ({ name: w.contactName.trim().split(/\s+/)[0], rating: w.rating!, note: w.ratingNote! })),
    photos, photosOn,
  }
}
