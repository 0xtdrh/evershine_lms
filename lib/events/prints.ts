/**
 * Events batch 3 (S1275) — everything printed for an event in one go: name tags, station signs (from its pieces), the hand-over
 * cards and the certificates. The pickup code itself is never printed or shown to the team: the family has it on the ticket.
 */
import { prisma } from '@/lib/prisma'
import type { Who } from '@/lib/places/server'
import { dayLine, eventFor } from './engine'
import type { Piece } from './template-rules'

export async function printsOf(user: Who, id: string) {
  const e = await eventFor(user, id)
  const [people, team] = await Promise.all([
    prisma.eventAttendee.findMany({
      where: { eventId: id, booking: { status: 'CONFIRMED' } }, orderBy: { name: 'asc' },
      select: { id: true, kind: true, name: true, certificateId: true, booking: { select: { ticket: true, contactName: true, contactPhone: true } } },
    }),
    (await import('@/lib/contacts/contact-log')).staffNames(e.team.map((t) => t.userId)),
  ])
  return {
    partners: await (await import('./partners')).shownPartners(id), title: { en: e.titleEn, ar: e.titleAr }, when: { en: dayLine(e, false), ar: dayLine(e, true) },
    people: people.map((p) => ({ id: p.id, kind: p.kind, name: p.name, ticket: p.booking.ticket, parent: p.booking.contactName, phone: p.booking.contactPhone })),
    team: e.team.map((t) => ({ id: t.id, name: team.get(t.userId) ?? '' })).filter((t) => t.name),
    stations: ((e.plan as Piece[] | null) ?? []).filter((p) => p.kind !== 'BREAK').map((p) => ({ id: p.id, title: p.title })),
    certificates: people.map((p) => p.certificateId).filter((x): x is string => !!x),
  }
}
