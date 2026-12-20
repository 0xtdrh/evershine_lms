/** Events batch 4 — the seats kept for partners (S1231). Alone in a file so the booking engine reads it without a circle. Pure rules: ./partner-rules.ts. */
import type { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { openSeats, type SeatHold } from './partner-rules'

type Db = Pick<typeof prisma, 'eventAttendee' | 'eventPartner'>
export async function holdsOf(db: Db, eventId: string): Promise<SeatHold[]> {
  const rows = await db.eventPartner.findMany({ where: { eventId, seats: { not: null } }, select: { partnerId: true, seats: true, holdUntil: true } })
  const out: SeatHold[] = []
  // one after the other: this also runs inside a transaction (one connection)
  for (const r of rows) out.push({ ...r, used: await db.eventAttendee.count({ where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED', channel: { startsWith: `PARTNER:${r.partnerId}` } } } }) })
  return out
}
/** The event's limit for a family that came through `mine` (null = no partner): the seats kept for the others are not its to take. */
export const limitFor = async (db: Db, e: { id: string; maxSeats: number | null }, mine: string | null) => (e.maxSeats === null ? null : openSeats(e.maxSeats, await holdsOf(db, e.id), cairoToday(), mine))
