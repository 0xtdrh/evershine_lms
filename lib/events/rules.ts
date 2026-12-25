/**
 * Events base (owner 18/12, docs/design-events.md + docs/plan-events.md batch 1) — PURE rules, tests/events-rules.test.ts.
 * Engine: lib/events/engine.ts. Nothing here touches the database.
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'
import { cairoDateTimeToUtc } from '@/lib/dates/cairo'
import { eventGuestSchema } from './guest-rules'
import { PRICE_UNITS, dayPlanSchema, kitSchema, ticketsSchema, tripSchema } from './special-input'

export const EVENT_KINDS = ['WORKSHOP', 'CAMP', 'COMPETITION', 'OPEN_DAY', 'TRIP', 'TALK', 'ONLINE', 'BIRTHDAY', 'OTHER'] as const
export type EventKind = (typeof EVENT_KINDS)[number]
/** BRANCH / PARTNER = a Campus row (campusId) · ONLINE = a link · OUTSIDE = an address written by hand */
export const PLACE_KINDS = ['BRANCH', 'PARTNER', 'ONLINE', 'OUTSIDE'] as const
/** OURS = children with an active group · FAMILIES = our families' children (brothers and sisters too) · ANYONE = guests too */
export const AUDIENCES = ['OURS', 'FAMILIES', 'ANYONE'] as const
export type Audience = (typeof AUDIENCES)[number]
export const EVENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CANCELLED', 'DONE'] as const
export type EventStatus = (typeof EVENT_STATUSES)[number]
/** ASK = a small «I agree» box on booking · TERMS = photos are part of the event's terms, shown before booking (owner 18/12, Q12) */
export const PHOTO_RULES = ['ASK', 'TERMS', 'NONE'] as const
/** who a price line is for */
export const PRICE_WHO = ['CHILD', 'ADULT'] as const
export type PriceWho = (typeof PRICE_WHO)[number]
/** which family the line fits; refId = subjectId for COURSE, partnerId for PARTNER (owner 18/12, Q3) */
export const PRICE_GROUPS = ['COURSE', 'PARTNER', 'OURS', 'GUEST', 'ANY'] as const
export type PriceGroup = (typeof PRICE_GROUPS)[number]
export const BOOKING_SOURCES = ['FAMILY', 'GUEST', 'DESK', 'FORM'] as const
export type BookingSource = (typeof BOOKING_SOURCES)[number]
export const BOOKING_STATUSES = ['CONFIRMED', 'WAITING', 'CANCELLED'] as const
export type BookingStatus = (typeof BOOKING_STATUSES)[number]
export const TEAM_ROLES = ['MANAGER', 'INSTRUCTOR', 'STAFF', 'VOLUNTEER'] as const
/** owner 18/12 (Q11): decided per event, a share of the event's income is allowed */
export const PAY_MODES = ['NONE', 'FIXED', 'HOURLY', 'DAILY', 'PERCENT'] as const
export type PayMode = (typeof PAY_MODES)[number]

const t = (n: number) => z.string().trim().max(n)
const ymd = realDay()
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const daySchema = z.object({ date: ymd, start: hm, end: hm, note: t(200).optional().nullable(),
  /** batch 5: the day's own plan (missing = leave what is saved), the families' show day */
  plan: dayPlanSchema.nullish(), isShow: z.boolean().default(false) })
  .refine((d) => d.end > d.start, { message: 'The end must be after the start · النهاية لازم تبقى بعد البداية', path: ['end'] })
export const priceSchema = z.object({
  who: z.enum(PRICE_WHO).default('CHILD'),
  group: z.enum(PRICE_GROUPS).default('ANY'),
  refId: z.string().max(40).optional().nullable(),
  amount: z.number().min(0).max(1_000_000),
  labelEn: t(80).optional().nullable(),
  labelAr: t(80).optional().nullable(),
  /** batch 5: the whole event / one day / a pack of days (a camp) */
  unit: z.enum(PRICE_UNITS).default('ALL'),
  packDays: z.number().int().min(2).max(60).nullish(),
}).refine((p) => (p.group === 'COURSE' || p.group === 'PARTNER') === !!p.refId, { message: 'Choose the course / partner of this price · اختار الكورس / الشريك للسعر ده', path: ['refId'] })
export const teamSchema = z.object({
  userId: z.string().min(1).max(40),
  role: z.enum(TEAM_ROLES).default('INSTRUCTOR'),
  payMode: z.enum(PAY_MODES).default('NONE'),
  payAmount: z.number().min(0).max(1_000_000).default(0),
})

export const eventInputSchema = z.object({
  kind: z.enum(EVENT_KINDS),
  titleEn: t(120).min(2),
  titleAr: t(120).min(2),
  descriptionEn: t(4000).optional().nullable(),
  descriptionAr: t(4000).optional().nullable(),
  placeKind: z.enum(PLACE_KINDS),
  campusId: z.string().max(40).optional().nullable(),
  address: t(300).optional().nullable(),
  onlineUrl: z.string().trim().url().max(500).optional().nullable().or(z.literal('')),
  showLiveUrl: z.string().trim().url().max(500).refine((s) => s.startsWith('https://'), 'The link starts with https:// · اللينك يبدأ بـ https://').optional().nullable().or(z.literal('')),
  audience: z.enum(AUDIENCES).default('ANYONE'),
  ageFrom: z.number().int().min(2).max(99).optional().nullable(),
  ageTo: z.number().int().min(2).max(99).optional().nullable(),
  subjectId: z.string().max(40).optional().nullable(),
  maxSeats: z.number().int().min(1).max(5000).optional().nullable(),
  waitingList: z.boolean().default(true),
  /** a family may cancel and get the money back to the wallet until this many hours before the start */
  cancelHours: z.number().int().min(0).max(720).default(24),
  showPortal: z.boolean().default(true),
  showWebsite: z.boolean().default(false),
  photoRule: z.enum(PHOTO_RULES).default('ASK'),
  termsEn: t(4000).optional().nullable(),
  termsAr: t(4000).optional().nullable(),
  stamp: z.boolean().default(true),
  certificate: z.boolean().default(false),
  managerUserId: z.string().max(40).optional().nullable(),
  days: z.array(daySchema).min(1).max(60),
  prices: z.array(priceSchema).max(30).default([]),
  team: z.array(teamSchema).max(40).default([]),
  /** S1331: this event's own choices for the guests' passport (missing = the company's) */
  guest: eventGuestSchema.nullish(),
  /** batch 5 (missing = leave what is saved): the language of the page, tickets, a trip, the box to the house, the budget */
  lang: z.enum(['AR', 'EN']).default('AR'),
  tickets: ticketsSchema.nullish(),
  trip: tripSchema.nullish(),
  kit: kitSchema.nullish(),
  budget: z.number().min(0).max(100_000_000).nullish(),
}).superRefine((e, ctx) => {
  for (const [i, p] of e.prices.entries()) {
    if (p.unit === 'ALL') continue
    const bad = p.who === 'ADULT' ? 'An adult pays for the whole event only · الكبير بيدفع للفعالية كلها بس'
      : e.days.length < 2 ? 'A price by day needs two days or more · السعر باليوم محتاج يومين أو أكتر'
      : p.unit === 'PACK' && (!p.packDays || p.packDays >= e.days.length) ? 'A pack is smaller than the whole event: 2 days or more · الباقة أقل من الفعالية كلها: يومين أو أكتر' : null
    if (bad) ctx.addIssue({ code: 'custom', path: ['prices', i, 'packDays'], message: bad })
  }
  if (e.tickets && (!!e.tickets.groupMin !== !!e.tickets.groupPct)) ctx.addIssue({ code: 'custom', path: ['tickets'], message: 'Group discount: write how many children and the % · خصم المجموعة: اكتب كام طفل والنسبة' })
  if ((e.placeKind === 'BRANCH' || e.placeKind === 'PARTNER') && !e.campusId) ctx.addIssue({ code: 'custom', path: ['campusId'], message: 'Choose the place · اختار المكان' })
  if (e.placeKind === 'OUTSIDE' && !e.address) ctx.addIssue({ code: 'custom', path: ['address'], message: 'Write the address · اكتب العنوان' })
  if (e.ageFrom && e.ageTo && e.ageFrom > e.ageTo) ctx.addIssue({ code: 'custom', path: ['ageTo'], message: 'The age «to» is smaller than «from» · السن «لحد» أصغر من «من»' })
  const dates = e.days.map((d) => d.date)
  if (new Set(dates).size !== dates.length) ctx.addIssue({ code: 'custom', path: ['days'], message: 'A day is written twice · يوم مكتوب مرتين' })
  if (!e.prices.some((p) => p.who === 'CHILD') && e.prices.length) ctx.addIssue({ code: 'custom', path: ['prices'], message: 'Add a price for the children · ضيف سعر للأطفال' })
})
export type EventInput = z.infer<typeof eventInputSchema>

/** The days in order; the event «starts» on the first one. */
export function sortDays<T extends { date: string; start: string }>(days: T[]): T[] {
  return [...days].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
}

/** Whole years on `on` (YYYY-MM-DD), birth = YYYY-MM-DD. */
export function ageOn(birth: string, on: string): number {
  const [by, bm, bd] = birth.split('-').map(Number)
  const [y, m, d] = on.split('-').map(Number)
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

export function ageFits(e: { ageFrom?: number | null; ageTo?: number | null }, age: number | null): boolean {
  if (age === null) return !e.ageFrom && !e.ageTo
  return (!e.ageFrom || age >= e.ageFrom) && (!e.ageTo || age <= e.ageTo)
}

/** What the system knows about the person a price is chosen for. */
export interface PriceFacts { ours: boolean; subjectIds: string[]; partnerIds: string[] }
export interface PriceLine { id: string; who: PriceWho; group: PriceGroup; refId: string | null; amount: number; unit?: string; packDays?: number | null }
const RANK: Record<PriceGroup, number> = { COURSE: 4, PARTNER: 3, OURS: 2, GUEST: 2, ANY: 1 }

/** The most specific line that fits; the cheaper one on a tie. null = this person cannot book (no line fits). No lines at all = free. */
export function pickPrice(lines: PriceLine[], who: PriceWho, f: PriceFacts): PriceLine | 'FREE' | null {
  const mine = lines.filter((l) => l.who === who)
  if (!lines.length || (!mine.length && who === 'ADULT')) return 'FREE'
  const fits = mine.filter((l) =>
    l.group === 'ANY' || (l.group === 'OURS' && f.ours) || (l.group === 'GUEST' && !f.ours)
    || (l.group === 'COURSE' && !!l.refId && f.subjectIds.includes(l.refId)) || (l.group === 'PARTNER' && !!l.refId && f.partnerIds.includes(l.refId)))
  if (!fits.length) return null
  return fits.sort((a, b) => RANK[b.group] - RANK[a.group] || a.amount - b.amount)[0]
}

/** May this child come at all (audience)? `family` = the child belongs to a family with an active student. */
export function audienceFits(a: Audience, f: { ours: boolean; family: boolean }): boolean {
  return a === 'ANYONE' || (a === 'FAMILIES' && (f.family || f.ours)) || (a === 'OURS' && f.ours)
}

/** Seats: children only; null = no limit. */
export function seatsLeft(maxSeats: number | null, takenChildren: number): number | null {
  return maxSeats === null ? null : Math.max(0, maxSeats - takenChildren)
}

/** How many of `want` children get a seat now; the rest wait (or are refused when there is no waiting list). */
export function placeChildren(i: { left: number | null; want: number; waitingList: boolean }): { now: number; waiting: number; refused: number } {
  if (i.left === null || i.want <= i.left) return { now: i.want, waiting: 0, refused: 0 }
  const rest = i.want - i.left
  return { now: i.left, waiting: i.waitingList ? rest : 0, refused: i.waitingList ? 0 : rest }
}

/** Brothers and sisters of one booking keep together: all of them get a seat or all wait. */
export function placeFamily(i: { left: number | null; want: number; waitingList: boolean }): 'NOW' | 'WAIT' | 'FULL' {
  if (i.left === null || i.want <= i.left) return 'NOW'
  return i.waitingList ? 'WAIT' : 'FULL'
}

/** The real moment a Cairo day + time starts (summer time aware). */
export function startsAt(day: { date: string; start: string }): Date {
  return cairoDateTimeToUtc(day.date, day.start)
}

/** The family may cancel by itself with the money back to the wallet until `cancelHours` before the start. */
export function familyMayCancel(first: { date: string; start: string }, cancelHours: number, now: Date): boolean {
  return now.getTime() <= startsAt(first).getTime() - cancelHours * 3_600_000
}

/** Booking is open while the event is published and its first day has not started. */
export function bookingOpen(e: { status: EventStatus }, first: { date: string; start: string }, now: Date): boolean {
  return e.status === 'PUBLISHED' && now.getTime() < startsAt(first).getTime()
}

/** Pay of one team member; `income` = the event's money in (paid − refunded) for PERCENT. */
export function teamPay(p: { payMode: PayMode; payAmount: number }, f: { hours: number; days: number; income: number }): number {
  const r = (x: number) => Math.round(x * 100) / 100
  switch (p.payMode) {
    case 'FIXED': return r(p.payAmount)
    case 'HOURLY': return r(p.payAmount * f.hours)
    case 'DAILY': return r(p.payAmount * f.days)
    case 'PERCENT': return r((Math.min(100, p.payAmount) / 100) * Math.max(0, f.income))
    default: return 0
  }
}

/** Hours of all days (for HOURLY pay). */
export function totalHours(days: { start: string; end: string }[]): number {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  return Math.round(days.reduce((a, d) => a + Math.max(0, m(d.end) - m(d.start)), 0) / 6) / 10
}

/** URL-safe short name from a title; `taken` decides the suffix. */
export function slugify(title: string, taken: (s: string) => boolean): string {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'event'
  if (!taken(base)) return base
  for (let n = 2; n < 1000; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`
  return `${base}-${Date.now().toString(36)}`
}

/** Ticket code (QR) and the pickup code: no 0/O/1/I so they can be read aloud. */
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function code(len: number, rnd: () => number = Math.random): string {
  let s = ''
  for (let i = 0; i < len; i++) s += ALPHA[Math.floor(rnd() * ALPHA.length)]
  return s
}

/** «EV-XXXXXXXX» on the ticket; the door scanner accepts the bare code too. */
export function normalizeTicket(raw: string): string {
  const s = raw.trim().toUpperCase().replace(/^.*\/T\//, '').replace(/^EV-/, '')
  return /^[A-Z2-9]{8}$/.test(s) ? s : ''
}

/** «Add to my calendar»: a small .ics with one entry per day (times in UTC, so phones show the Cairo time right). */
export function icsFor(e: { slug: string; title: string; place: string; days: { date: string; start: string; end: string }[] }): string {
  const z = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
  const rows = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TechNova//Events//AR', 'CALSCALE:GREGORIAN']
  for (const d of sortDays(e.days)) {
    rows.push('BEGIN:VEVENT', `UID:${e.slug}-${d.date}@technova`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(cairoDateTimeToUtc(d.date, d.start))}`, `DTEND:${z(cairoDateTimeToUtc(d.date, d.end))}`,
      `SUMMARY:${esc(e.title)}`, ...(e.place ? [`LOCATION:${esc(e.place)}`] : []), 'END:VEVENT')
  }
  rows.push('END:VCALENDAR')
  return rows.join('\r\n') + '\r\n'
}
