/**
 * Events batch 5 (docs/plan-events.md) — PURE rules of camps and the special kinds, tests/event-special-rules.test.ts:
 * a camp's price (whole / by day / a pack of days), seats per day, smart tickets (S1196: group, brothers, scholarship seats),
 * private events (S1193, S1194), a trip (permission, weather S1283), the box to the house (S1200), an event's account (S1197),
 * and the settings `events.special`.
 */
import { z } from 'zod'
import { pickPrice, type PriceFacts, type PriceLine, type PriceWho } from './rules'
import { daysOf, type PriceUnit, type Tickets } from './special-input'

const t = (n: number) => z.string().trim().max(n)
const r2 = (n: number) => Math.round(n * 100) / 100

export * from './special-input'

// ── a camp's price ──────────────────────────────────────────────────────────

export interface UnitLine extends PriceLine { unit: PriceUnit; packDays: number | null }

/** May a family choose some of the days? Only when a price by day or by pack is written. */
export const picksDays = (lines: Pick<UnitLine, 'unit' | 'who'>[], dayCount: number) => dayCount > 1 && lines.some((l) => l.who === 'CHILD' && l.unit !== 'ALL')

/** The line that fits this person for each way of paying (the most specific one of each). */
function ways(lines: UnitLine[], who: PriceWho, f: PriceFacts) {
  const best = (xs: UnitLine[]) => { const p = xs.length ? pickPrice(xs, who, f) : null; return p && p !== 'FREE' ? (p as UnitLine) : null }
  const mine = lines.filter((l) => l.who === who)
  const sizes = [...new Set(mine.filter((l) => l.unit === 'PACK' && l.packDays).map((l) => l.packDays!))]
  return {
    whole: best(mine.filter((l) => l.unit === 'ALL')), day: best(mine.filter((l) => l.unit === 'DAY')),
    packs: sizes.map((n) => best(mine.filter((l) => l.unit === 'PACK' && l.packDays === n))).filter((x): x is UnitLine => !!x),
  }
}

export interface Quote { amount: number; priceId: string | null; unit: PriceUnit | 'FREE' }
/**
 * The cheapest honest price for `picked` days out of `total` (null = every day). Days are covered by the day price and the
 * packs exactly; the whole-event price is used when it is not dearer. No lines (or no adult line) = free. null = this person
 * cannot book these days (nothing written covers them).
 */
export function quoteFor(lines: UnitLine[], who: PriceWho, f: PriceFacts, picked: number | null, total: number): Quote | null {
  if (!lines.length || (who === 'ADULT' && !lines.some((l) => l.who === 'ADULT'))) return { amount: 0, priceId: null, unit: 'FREE' }
  const w = ways(lines, who, f)
  const n = picked === null || picked >= total ? total : picked
  if (n < 1) return null
  // the cheapest way to cover exactly k days
  const best: ({ amount: number; line: UnitLine } | null)[] = [{ amount: 0, line: w.day ?? w.packs[0] ?? w.whole! }]
  const steps = [...(w.day ? [{ size: 1, line: w.day }] : []), ...w.packs.map((p) => ({ size: p.packDays!, line: p }))]
  for (let k = 1; k <= n; k++) {
    let got: { amount: number; line: UnitLine } | null = null
    for (const s of steps) {
      const from = k >= s.size ? best[k - s.size] : null
      if (from && (!got || from.amount + s.line.amount < got.amount)) got = { amount: r2(from.amount + s.line.amount), line: s.line }
    }
    best[k] = got
  }
  const split = best[n]
  if (w.whole && (n === total || split) && (!split || w.whole.amount <= split.amount)) return { amount: w.whole.amount, priceId: w.whole.id, unit: 'ALL' }
  return split ? { amount: split.amount, priceId: split.line.id, unit: split.line.unit } : null
}

/** The days a person picked, in order; every day or nothing = null (the whole event). Days that are not the event's are refused. */
export function cleanDays(picked: string[] | null | undefined, eventDays: string[]): { ok: true; days: string[] | null } | { ok: false } {
  if (!picked?.length) return { ok: true, days: null }
  const set = [...new Set(picked)].sort()
  if (set.some((d) => !eventDays.includes(d))) return { ok: false }
  return { ok: true, days: set.length === eventDays.length ? null : set }
}

/** Children on each day. */
export function perDay(eventDays: string[], rows: { days: unknown }[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(eventDays.map((d) => [d, 0]))
  for (const r of rows) for (const d of daysOf(r.days) ?? eventDays) if (d in out) out[d]++
  return out
}
/** The fullest day decides how many seats the whole event still has. */
export const fullestDay = (byDay: Record<string, number>) => Math.max(0, ...Object.values(byDay))
/** Do these children fit, each on his own days? */
export function familyFits(maxSeats: number | null, taken: Record<string, number>, wanted: { days: unknown }[]): boolean {
  if (maxSeats === null) return true
  const want = perDay(Object.keys(taken), wanted)
  return Object.keys(taken).every((d) => want[d] === 0 || taken[d] + want[d] <= maxSeats)
}

// ── smart tickets: one offer per booking, the biggest (S1196) ───────────────

export interface Cut { why: string; pct: number; amounts: number[] }
/** `kids` / `adults` = full prices. The booking's own offer (early, a friend …), the group's and the brothers' are compared in money; one wins. */
export function bestCut(kids: number[], adults: number[], offer: { pct: number; why: string } | null, tk: Tickets): Cut {
  const off = (a: number, pct: number) => r2(a * (1 - pct / 100))
  const all: Cut[] = []
  if (offer && offer.pct > 0) all.push({ why: offer.why, pct: offer.pct, amounts: [...kids, ...adults].map((a) => off(a, offer.pct)) })
  if (tk.groupMin && tk.groupPct && kids.length >= tk.groupMin) all.push({ why: 'GROUP', pct: tk.groupPct, amounts: [...kids.map((a) => off(a, tk.groupPct!)), ...adults] })
  if (tk.siblingPct && kids.length > 1) {
    const first = kids.indexOf(Math.max(...kids))
    all.push({ why: 'SIBLING', pct: tk.siblingPct, amounts: [...kids.map((a, i) => (i === first ? a : off(a, tk.siblingPct!))), ...adults] })
  }
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
  const full = [...kids, ...adults]
  const won = all.sort((a, b) => sum(a.amounts) - sum(b.amounts))[0]
  return won && sum(won.amounts) < sum(full) ? won : { why: '', pct: 0, amounts: full }
}

// ── private events (S1193, S1194) ───────────────────────────────────────────

export const HOST_KINDS = ['FAMILY', 'COMPANY', 'SCHOOL', 'HOTEL', 'OTHER'] as const
export type HostKind = (typeof HOST_KINDS)[number]
export const hostSchema = z.object({
  kind: z.enum(HOST_KINDS),
  name: t(120).min(2),
  contactName: t(120).nullish(),
  phone: t(20).nullish(),
  amount: z.number().min(0).max(10_000_000).default(0),
  note: t(500).nullish(),
})
export type HostInput = z.infer<typeof hostSchema>
/** What a body still owes: agreed − (in − out). Negative = we hold more than agreed. */
export function hostBalance(amount: number, pays: { direction: string; amount: number }[]) {
  const paid = r2(pays.reduce((s, p) => s + (p.direction === 'OUT' ? -p.amount : p.amount), 0))
  return { paid, left: r2(amount - paid) }
}

// ── settings `events.special` ───────────────────────────────────────────────

const packSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,12}$/), ar: t(80).min(2), en: t(80).default(''), kids: z.number().int().min(1).max(200),
  minutes: z.number().int().min(30).max(600), price: z.number().min(0).max(1_000_000), textAr: t(400).default(''), textEn: t(400).default(''),
})
export type BirthdayPack = z.infer<typeof packSchema>
export const specialSchema = z.object({
  birthday: z.object({
    on: z.boolean().default(false),
    /** days between the request and the party */
    daysBefore: z.number().int().min(1).max(60).default(5),
    /** each child over the package's number */
    extraChild: z.number().min(0).max(10_000).default(0),
    packs: z.array(packSchema).max(8).default([]),
  }).default({}),
  /** S1288: our Google review page, shown to a family that gave 5 of 5 */
  googleUrl: z.string().trim().url().max(500).refine((u) => u.startsWith('https://'), 'https://').nullable().default(null),
  /** S1201: this many children waiting = the system suggests a second date */
  secondAt: z.number().int().min(1).max(200).default(8),
  /** S1198: the youngest volunteer */
  volunteerAge: z.number().int().min(8).max(21).default(13),
  /** S1287: the team's message the evening before */
  brief: z.object({ on: z.boolean().default(true), hour: z.number().int().min(14).max(22).default(19) }).default({}),
  /** S1283: an event outside is checked against these */
  weather: z.object({ on: z.boolean().default(true), heat: z.number().min(25).max(55).default(38), wind: z.number().min(10).max(120).default(40) }).default({}),
})
export type SpecialSettings = z.infer<typeof specialSchema>
/** A saved part that no longer passes falls back to its default, the others stay. */
export function cleanSpecial(raw: unknown): SpecialSettings {
  const all = specialSchema.safeParse(raw ?? {})
  if (all.success) return all.data
  const base = specialSchema.parse({})
  const src = (raw ?? {}) as Record<string, unknown>
  const out: Record<string, unknown> = { ...base }
  for (const k of Object.keys(base)) { const one = specialSchema.safeParse({ [k]: src[k] }); if (one.success) out[k] = (one.data as Record<string, unknown>)[k] }
  return out as SpecialSettings
}

/** A birthday's price: the package + each child over its number. */
export const birthdayPrice = (p: Pick<BirthdayPack, 'price' | 'kids'>, guests: number, extraChild: number) => r2(p.price + Math.max(0, guests - p.kids) * extraChild)

/** The next year this birthday comes on or after `today` (29 Feb = 1 Mar in a normal year). */
export function nextBirthday(birth: string, today: string): string {
  const [, m, d] = birth.split('-')
  for (let y = Number(today.slice(0, 4)); ; y++) {
    const leap = new Date(Date.UTC(y, 2, 0)).getUTCDate() === 29
    const day = m === '02' && d === '29' && !leap ? `${y}-03-01` : `${y}-${m}-${d}`
    if (day >= today) return day
  }
}

// ── weather (S1283) ─────────────────────────────────────────────────────────

export interface DayWeather { date: string; maxC: number; windKmh: number; rainMm: number }
export const WEATHER_ALERTS = ['HEAT', 'WIND', 'RAIN'] as const
export function weatherAlerts(w: DayWeather, s: SpecialSettings['weather']): (typeof WEATHER_ALERTS)[number][] {
  return [...(w.maxC >= s.heat ? ['HEAT' as const] : []), ...(w.windKmh >= s.wind ? ['WIND' as const] : []), ...(w.rainMm >= 1 ? ['RAIN' as const] : [])]
}
/** met.no «compact» answer → the worst of each Cairo day between 06:00 and 22:00. */
export function readForecast(body: unknown, hourOf: (d: Date) => { date: string; hour: number }): DayWeather[] {
  const rows = (body as { properties?: { timeseries?: { time: string; data?: { instant?: { details?: Record<string, number> }; next_1_hours?: { details?: Record<string, number> }; next_6_hours?: { details?: Record<string, number> } } }[] } })?.properties?.timeseries
  if (!Array.isArray(rows)) return []
  const out = new Map<string, DayWeather>()
  for (const r of rows) {
    const at = new Date(r.time)
    if (Number.isNaN(at.getTime())) continue
    const { date, hour } = hourOf(at)
    if (hour < 6 || hour >= 22) continue
    const x = r.data?.instant?.details ?? {}
    const w = out.get(date) ?? { date, maxC: -99, windKmh: 0, rainMm: 0 }
    w.maxC = Math.max(w.maxC, Math.round(Number(x.air_temperature ?? -99)))
    w.windKmh = Math.max(w.windKmh, Math.round(Number(x.wind_speed ?? 0) * 3.6))
    w.rainMm = r2(w.rainMm + Number(r.data?.next_1_hours?.details?.precipitation_amount ?? r.data?.next_6_hours?.details?.precipitation_amount ?? 0))
    out.set(date, w)
  }
  return [...out.values()].filter((w) => w.maxC > -99).sort((a, b) => a.date.localeCompare(b.date))
}

// ── an event's account (S1197) and the report (S1289) ───────────────────────

export interface Account { /** batch 4: with the partners, + = they pay us (inside income), − = we pay them (inside cost) */ partners: number; income: number; expenses: number; team: number; cost: number; profit: number; budget: number | null; left: number | null; over: boolean; costFrom: 'REAL' | 'TYPED' | 'PLANNED' }
/**
 * Real costs = the linked expenses + the team's pay. Before any expense is linked: the cost the manager typed for the whole
 * event, else what the template planned; `costFrom` says which, so nobody reads a plan as the truth.
 */
export function accountOf(i: { income: number; expenses: number; team: number; planned: number; typed?: number | null; linked: number; budget: number | null; partners?: number }): Account {
  const from = i.linked > 0 ? 'REAL' : i.typed != null ? 'TYPED' : i.planned > 0 ? 'PLANNED' : 'REAL'
  // a typed / planned cost is the whole event's, the instructors in it: the team's pay is not counted twice
  const things = from === 'REAL' ? i.expenses : Math.max(0, (i.typed ?? i.planned) - i.team)
  const partners = r2(i.partners ?? 0), income = r2(i.income + Math.max(0, partners))
  const cost = r2(things + i.team + Math.max(0, -partners))
  return { partners, income, expenses: r2(things), team: r2(i.team), cost, profit: r2(income - cost), budget: i.budget, left: i.budget == null ? null : r2(i.budget - cost), over: i.budget != null && cost > i.budget, costFrom: from }
}

export interface ReportEvent { id: string; kind: string; templateId: string | null; came: number; booked: number; income: number; cost: number; joined: number; rating: number | null }
export interface ReportSum { events: number; booked: number; came: number; income: number; cost: number; profit: number; joined: number; perStudent: number | null; rating: number | null }
/** Sum of some events; perStudent = what one new student cost us (null when nobody joined or nothing was lost). */
export function sumEvents(rows: ReportEvent[]): ReportSum {
  const s = (f: (r: ReportEvent) => number) => r2(rows.reduce((a, r) => a + f(r), 0))
  const rated = rows.filter((r) => r.rating != null)
  const income = s((r) => r.income), cost = s((r) => r.cost), joined = s((r) => r.joined)
  return {
    events: rows.length, booked: s((r) => r.booked), came: s((r) => r.came), income, cost, profit: r2(income - cost), joined,
    perStudent: joined > 0 && cost > income ? r2((cost - income) / joined) : null,
    rating: rated.length ? Math.round((rated.reduce((a, r) => a + r.rating!, 0) / rated.length) * 10) / 10 : null,
  }
}
/** The same numbers for each kind / template, the one that brought most students first. */
export function compareBy(rows: ReportEvent[], key: (r: ReportEvent) => string | null): (ReportSum & { key: string })[] {
  const keys = [...new Set(rows.map(key).filter((k): k is string => !!k))]
  return keys.map((k) => ({ key: k, ...sumEvents(rows.filter((r) => key(r) === k)) })).sort((a, b) => b.joined - a.joined || b.profit - a.profit)
}

// ── a second date (S1201) ───────────────────────────────────────────────────

/** Enough children wait for a seat, and no second date was made yet. */
export const secondDateDue = (e: { status: string; waiting: number; repeated: boolean }, at: number) => e.status === 'PUBLISHED' && !e.repeated && e.waiting >= at
/** The same days moved to a new first day (times stay). */
export function shiftDays<T extends { date: string }>(days: T[], first: string): T[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date))
  const by = Math.round((Date.parse(`${first}T12:00:00Z`) - Date.parse(`${sorted[0].date}T12:00:00Z`)) / 86_400_000)
  return sorted.map((d) => ({ ...d, date: new Date(Date.parse(`${d.date}T12:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10) }))
}

/** Full hours a volunteer helped, from the event's hours of the days. */
export const volunteerHours = (n: number) => Math.round(Math.max(0, Math.min(200, n)) * 2) / 2
