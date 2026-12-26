/**
 * S1407 (owner 20/12): before making an event, what our own past events of the same kind say — which day and which time
 * filled best, and the price that still filled. Only from the system's numbers (no guessing): with fewer than 3 finished
 * events of the kind nothing is said.
 */
import { prisma } from '@/lib/prisma'

export interface PastEvent { date: string; start: string; seats: number | null; children: number; price: number }
export interface Advice {
  events: number
  day: { weekday: number; fill: number } | null
  band: { key: 'MORNING' | 'AFTERNOON' | 'EVENING'; fill: number } | null
  price: { amount: number; fill: number } | null
  avgChildren: number
}

const BANDS = { MORNING: { en: 'morning', ar: 'الصبح' }, AFTERNOON: { en: 'afternoon', ar: 'بعد الضهر' }, EVENING: { en: 'evening', ar: 'بالليل' } } as const
export const bandOf = (start: string): keyof typeof BANDS => (start < '13:00' ? 'MORNING' : start < '17:00' ? 'AFTERNOON' : 'EVENING')
const weekdayOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay()
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0)
const r2 = (n: number) => Math.round(n * 100) / 100

/** Pure: fill = children ÷ seats (no seat limit = against the biggest crowd we had). A group needs 2 events to count. */
export function advise(rows: PastEvent[]): Advice | null {
  if (rows.length < 3) return null
  const most = Math.max(1, ...rows.map((r) => r.children))
  const fill = (r: PastEvent) => Math.min(1, r.children / Math.max(1, r.seats ?? most))
  const best = <K extends string | number>(key: (r: PastEvent) => K) => {
    const m = new Map<K, number[]>()
    for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), fill(r)])
    const ok = [...m.entries()].filter(([, v]) => v.length >= 2).map(([k, v]) => ({ k, fill: r2(avg(v)) }))
    return ok.length > 1 ? ok.sort((a, b) => b.fill - a.fill)[0] : null
  }
  const d = best((r) => weekdayOf(r.date)), b = best((r) => bandOf(r.start))
  // the highest price among the events that filled 80%+ (else the price of the best-filled event)
  const paid = rows.filter((r) => r.price > 0)
  const full = paid.filter((r) => fill(r) >= 0.8).sort((a, b) => b.price - a.price)[0] ?? [...paid].sort((a, b) => fill(b) - fill(a))[0]
  return {
    events: rows.length,
    day: d && { weekday: d.k as number, fill: d.fill },
    band: b && { key: b.k as keyof typeof BANDS, fill: b.fill },
    price: full ? { amount: full.price, fill: r2(fill(full)) } : null,
    avgChildren: Math.round(avg(rows.map((r) => r.children))),
  }
}
export const bandName = (k: keyof typeof BANDS) => BANDS[k]

/** The finished events of this kind in the last year (this place first; all places when it has fewer than 3). */
export async function bestTime(kind: string, campusId?: string | null): Promise<(Advice & { scope: 'PLACE' | 'ALL' }) | null> {
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10)
  const load = async (campus: string | null) => {
    const ev = await prisma.event.findMany({
      where: { kind, status: 'DONE', ...(campus ? { campusId: campus } : {}), days: { some: { date: { gte: since } } } },
      select: { id: true, maxSeats: true, days: { select: { date: true, start: true }, orderBy: { date: 'asc' }, take: 1 }, prices: { where: { who: 'CHILD' }, select: { amount: true, unit: true } } },
      take: 300,
    })
    if (!ev.length) return []
    const counts = await prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId: { in: ev.map((e) => e.id) }, kind: 'CHILD', booking: { status: { not: 'CANCELLED' } } }, _count: { _all: true } })
    const n = new Map(counts.map((c) => [c.eventId, c._count._all]))
    return ev.filter((e) => e.days[0]).map((e) => {
      const all = e.prices.filter((p) => p.unit === 'ALL').map((p) => Number(p.amount))
      return { date: e.days[0].date, start: e.days[0].start, seats: e.maxSeats, children: n.get(e.id) ?? 0, price: all.length ? Math.max(...all) : 0 }
    })
  }
  if (campusId) {
    const here = advise(await load(campusId))
    if (here) return { ...here, scope: 'PLACE' }
  }
  const all = advise(await load(null))
  return all && { ...all, scope: 'ALL' }
}
