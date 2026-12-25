/**
 * Events batch 4 (docs/plan-events.md) — the partners of an event: PURE rules, tests/event-partner-rules.test.ts.
 * Engines: ./partners.ts (one event, seats, money), ./partner-desk.ts (proposals, invitations, places, scores, the portal).
 * Every balance is from TechNova's side: + = the partner owes us, − = we owe it (like lib/partners/statement.ts).
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'

export const EVENT_PARTNER_ROLES = ['VENUE', 'CO_HOST', 'SPONSOR', 'CLIENT', 'REFERRER', 'MEDIA'] as const
export type EventPartnerRole = (typeof EVENT_PARTNER_ROLES)[number]
export const PARTNER_ROLE_NAME: Record<EventPartnerRole, { en: string; ar: string; icon: string }> = {
  VENUE: { en: 'The place', ar: 'صاحب المكان', icon: '🏛️' },
  CO_HOST: { en: 'Co-organiser', ar: 'شريك في التنظيم', icon: '🤝' },
  SPONSOR: { en: 'Sponsor', ar: 'راعي', icon: '⭐' },
  CLIENT: { en: 'Client', ar: 'عميل', icon: '🏢' },
  REFERRER: { en: 'Brings families', ar: 'بيجيب عيلات', icon: '📣' },
  MEDIA: { en: 'Media', ar: 'إعلام', icon: '📷' },
}

/**
 * The money pieces. PERCENT / FIXED / PER_CHILD are the share of whoever does NOT collect from the families: the partner's when
 * TechNova collects, TechNova's when the partner collects. PER_BROUGHT and RENT are always ours to pay, SPONSOR always the partner's.
 */
export const PIECE_KINDS = ['PERCENT', 'FIXED', 'PER_CHILD', 'PER_BROUGHT', 'RENT', 'SPONSOR'] as const
export type MoneyKind = (typeof PIECE_KINDS)[number]
export interface MoneyPiece { kind: MoneyKind; value: number }
export const PIECE_NAME: Record<MoneyKind, { en: string; ar: string }> = {
  PERCENT: { en: 'of the event income', ar: 'من دخل الفعالية' },
  FIXED: { en: 'Fixed amount', ar: 'مبلغ ثابت' },
  PER_CHILD: { en: 'Per child who came', ar: 'على كل طفل حضر' },
  PER_BROUGHT: { en: 'Per child it brought (came)', ar: 'على كل طفل جابه وحضر' },
  RENT: { en: 'Rent of the place', ar: 'إيجار المكان' },
  SPONSOR: { en: 'Sponsorship', ar: 'رعاية' },
}

const r2 = (n: number) => Math.round(n * 100) / 100
const t = (n: number) => z.string().trim().max(n)
const ymd = realDay()
const piece = z.object({ kind: z.enum(PIECE_KINDS), value: z.number().positive().max(10_000_000) })
  .refine((p) => p.kind !== 'PERCENT' || p.value <= 100, { message: 'A percentage is 100 at most · النسبة 100 بالكتير' })

export const packSchema = z.object({ key: z.string().regex(/^[a-z0-9]{1,12}$/), ar: t(60).min(1), en: t(60).default(''), amount: z.number().min(0).max(10_000_000), benefits: z.array(t(160).min(1)).max(12).default([]) })
export type SponsorPack = z.infer<typeof packSchema>
export const eventPartnerSchema = z.object({
  partnerId: z.string().min(1).max(40),
  roles: z.array(z.enum(EVENT_PARTNER_ROLES)).min(1, { message: 'Choose what it does in the event · اختار دوره في الفعالية' }),
  pieces: z.array(piece).max(6).default([]),
  seats: z.number().int().min(1).max(5000).nullish(), seatPrice: z.number().min(0).max(1_000_000).nullish(), holdUntil: ymd.nullish(),
  showLogo: z.boolean().default(true), askContact: z.boolean().default(false), packKey: z.string().max(12).nullish(),
}).refine((v) => new Set(v.pieces.map((p) => p.kind)).size === v.pieces.length, { message: 'Each kind of money once · كل نوع فلوس مرة واحدة' })
export type EventPartnerInput = z.infer<typeof eventPartnerSchema>

export function rolesOf(raw: unknown): EventPartnerRole[] {
  const l = Array.isArray(raw) ? raw : []
  return EVENT_PARTNER_ROLES.filter((r) => l.includes(r))
}
export function piecesOf(raw: unknown): MoneyPiece[] {
  const p = z.array(piece).safeParse(raw ?? [])
  return p.success ? (p.data as MoneyPiece[]) : []
}
export const packOf = (raw: unknown): SponsorPack | null => { const p = packSchema.safeParse(raw); return p.success ? p.data : null }

// ── the settings: sponsor packages (S1244) ──────────────────────────────────

export const partnerSettingsSchema = z.object({ packs: z.array(packSchema).max(8).refine((l) => new Set(l.map((p) => p.key)).size === l.length, { message: 'A package is written twice · باقة مكتوبة مرتين' }),
  /** owner 21/12: the sponsor report may show children's photos (only of families who agreed to photos); off = never */
  reportPhotos: z.boolean().default(false),
})
export type PartnerSettings = z.infer<typeof partnerSettingsSchema>
/** Amounts start at 0: the owner writes them before a package is sold. */
export const DEFAULT_PACKS: SponsorPack[] = [
  { key: 'bronze', ar: 'برونزي', en: 'Bronze', amount: 0, benefits: ['اللوجو على صفحة الفعالية والتذكرة'] },
  { key: 'silver', ar: 'فضي', en: 'Silver', amount: 0, benefits: ['اللوجو على صفحة الفعالية والتذكرة والشهادة', 'بوست شكر على صفحاتنا'] },
  { key: 'gold', ar: 'ذهبي', en: 'Gold', amount: 0, benefits: ['اللوجو على كل حاجة + شاشة الفعالية', 'بوست شكر على صفحاتنا', 'ركن باسم الراعي يوم الفعالية', 'كلمة 3 دقايق في الافتتاح'] },
]
export function cleanPartnerSettings(raw: unknown): PartnerSettings {
  const p = partnerSettingsSchema.safeParse(raw)
  return p.success ? p.data : { packs: DEFAULT_PACKS, reportPhotos: false }
}

// ── the money (S1230) ───────────────────────────────────────────────────────

/** `income` = what the families paid TechNova (net), or — when the partner collects — what the families were booked for. */
export interface ShareFacts { income: number; came: number; brought: number }
export interface ShareLine { kind: MoneyKind; label: string; labelAr: string; quantity: number; rate: number; amount: number; payer: 'TECHNOVA' | 'PARTNER' }
export function eventShare(pieces: MoneyPiece[], f: ShareFacts, partnerCollects: boolean): { lines: ShareLine[]; balance: number } {
  const lines = pieces.map((p): ShareLine => {
    const n = PIECE_NAME[p.kind]
    const payer = p.kind === 'SPONSOR' ? 'PARTNER' : p.kind === 'RENT' || p.kind === 'PER_BROUGHT' ? 'TECHNOVA' : partnerCollects ? 'PARTNER' : 'TECHNOVA'
    const [quantity, rate, amount] = p.kind === 'PERCENT' ? [Math.max(0, f.income), p.value, (Math.max(0, f.income) * p.value) / 100]
      : p.kind === 'PER_CHILD' ? [f.came, p.value, f.came * p.value] : p.kind === 'PER_BROUGHT' ? [f.brought, p.value, f.brought * p.value] : [1, p.value, p.value]
    const of = p.kind === 'PERCENT' ? `${p.value}% ` : ''
    return { kind: p.kind, label: of + n.en, labelAr: of + n.ar, quantity: r2(quantity), rate, amount: r2(amount), payer }
  })
  return { lines, balance: r2(lines.reduce((s, l) => s + (l.payer === 'PARTNER' ? l.amount : -l.amount), 0)) }
}

// ── the calculator (S1247) ──────────────────────────────────────────────────

export interface CalcInput { children: number; price: number; fixed: number; perChild: number; pieces: MoneyPiece[]; partnerCollects: boolean }
/** Before the deal: what each side takes home at this number of children, and the fewest children that lose us nothing (null = never). */
export function calculate(i: CalcInput) {
  const at = (n: number) => {
    const income = r2(n * i.price)
    const { balance } = eventShare(i.pieces, { income, came: n, brought: 0 }, i.partnerCollects)
    const ours = r2((i.partnerCollects ? 0 : income) + balance - i.fixed - n * i.perChild)
    return { income, balance, ours, partner: r2((i.partnerCollects ? income : 0) - balance) }
  }
  let even: number | null = null
  for (let n = 0; n <= 1000 && even === null; n++) if (at(n).ours >= 0) even = n
  return { ...at(i.children), even }
}

// ── the kept seats (S1231) ──────────────────────────────────────────────────

/** The partner a booking came from («PARTNER:<id>», with or without the B version mark), else null. */
export const partnerOfChannel = (channel: string | null | undefined): string | null => /^PARTNER:([a-z0-9]{10,30})(\.[AB])?$/i.exec(channel ?? '')?.[1] ?? null
export interface SeatHold { partnerId: string; seats: number | null; holdUntil: string | null; used: number }
const holds = (h: SeatHold, today: string) => (h.seats && (!h.holdUntil || h.holdUntil >= today) ? Math.max(0, h.seats - h.used) : 0)
/** Seats nobody else may take now: those kept for the OTHER partners and not used yet. */
export const heldSeats = (list: SeatHold[], today: string, mine: string | null = null) => list.reduce((s, h) => s + (h.partnerId === mine ? 0 : holds(h, today)), 0)
/** What the event's limit is for this family; never under 0. */
export const openSeats = (maxSeats: number | null, list: SeatHold[], today: string, mine: string | null = null) => (maxSeats === null ? null : Math.max(0, maxSeats - heldSeats(list, today, mine)))
/** The partner's own price holds while the whole family fits in its seats and the date has not passed. */
export const inPartnerSeats = (h: SeatHold | undefined, children: number, today: string) => !!h && holds(h, today) >= children && children > 0

// ── the partner's file and score (S1236, S1237, S1249) ──────────────────────

export interface ScoreFacts { events: number; cancelled: number; ratings: number[]; lateStatements: number; brought: number }
/** 0–100 for our team only: our ratings, less late money and cancelled events. null = no finished event yet. */
export function partnerScore(f: ScoreFacts): number | null {
  if (!f.events) return null
  const base = f.ratings.length ? (f.ratings.reduce((s, n) => s + n, 0) / f.ratings.length) * 20 : 70
  return Math.max(0, Math.min(100, Math.round(base - f.lateStatements * 10 - f.cancelled * 10)))
}

/** S1401: why the score is what it is, in the team's words (+ up, − down, · a fact). */
export function scoreWhy(f: ScoreFacts): { sign: '+' | '-' | '·'; en: string; ar: string }[] {
  if (!f.events) return []
  const out: { sign: '+' | '-' | '·'; en: string; ar: string }[] = []
  if (f.ratings.length) {
    const avg = Math.round((f.ratings.reduce((s, n) => s + n, 0) / f.ratings.length) * 10) / 10
    out.push({ sign: avg >= 4 ? '+' : avg < 3 ? '-' : '·', en: `Our rating ${avg}/5 after ${f.ratings.length} event(s)`, ar: `تقييمنا ${avg} من 5 بعد ${f.ratings.length} فعالية` })
  } else out.push({ sign: '·', en: 'Not rated by us yet (starts from 70)', ar: 'لسه ماقيّمناهوش (بيبدأ من 70)' })
  if (f.lateStatements) out.push({ sign: '-', en: `${f.lateStatements} statement(s) unpaid for over a month (−10 each)`, ar: `${f.lateStatements} كشف حساب متأخر أكتر من شهر (−10 لكل واحد)` })
  if (f.cancelled) out.push({ sign: '-', en: `${f.cancelled} cancelled event(s) (−10 each)`, ar: `${f.cancelled} فعالية اتلغت (−10 لكل واحدة)` })
  if (f.brought) out.push({ sign: '+', en: `Brought ${f.brought} child(ren) who came`, ar: `جاب ${f.brought} طفل حضروا` })
  return out
}

// ── the places directory (S1246) ────────────────────────────────────────────

export const freeTimeSchema = z.object({ day: z.number().int().min(0).max(6), from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), to: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).refine((x) => x.to > x.from, { message: 'The end must be after the start · النهاية لازم تبقى بعد البداية' })
export type FreeTime = z.infer<typeof freeTimeSchema>
export const venueSchema = z.object({ eventSeats: z.number().int().min(1).max(5000).nullable(), eventTools: t(500).nullable(), freeTimes: z.array(freeTimeSchema).max(21) })
export const freeTimesOf = (raw: unknown): FreeTime[] => { const p = z.array(freeTimeSchema).safeParse(raw ?? []); return p.success ? (p.data as FreeTime[]) : [] }
/** null = the place wrote no free times (not known), else whether the event fits inside one of them. */
export function placeIsFree(times: FreeTime[], weekday: number, start: string, end: string): boolean | null {
  return times.length ? times.some((x) => x.day === weekday && x.from <= start && x.to >= end) : null
}
/** The group sessions that run in the place while the event does (a session with no length = 90 minutes). */
export function clashes(sessions: { name: string; time: string; minutes?: number | null }[], start: string, end: string) {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  return sessions.filter((s) => m(s.time) < m(end) && m(s.time) + (s.minutes || 90) > m(start))
}

/** S1398: the starts worth trying on one weekday — inside the place's free times when it has them, else the usual event times. */
export function candidateStarts(times: FreeTime[], weekday: number, minutes: number, usual = ['10:00', '13:00', '16:00', '18:00']): { start: string; end: string }[] {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
  const len = Math.max(30, Math.min(12 * 60, Math.round(minutes)))
  const starts = times.length
    ? times.filter((x) => x.day === weekday).flatMap((x) => { const out: number[] = []; for (let s = m(x.from); s + len <= m(x.to) && out.length < 4; s += 120) out.push(s); return out })
    : usual.map(m)
  return [...new Set(starts)].filter((s) => s + len <= 23 * 60 + 59).sort((a, b) => a - b).map((s) => ({ start: hhmm(s), end: hhmm(s + len) }))
}

// ── from outside: a proposal (S1235) and the sign-up link (S1250) ───────────

export const proposalSchema = z.object({ templateId: z.string().max(40).nullish(), title: t(120).min(3), date: ymd.nullish(), children: z.number().int().min(1).max(5000).nullish(), idea: t(1500).nullish() })
export const ratingSchema = z.object({ rating: z.number().int().min(1).max(5), note: t(500).nullish() })
export const inviteSchema = z.object({ name: t(120).min(2), roles: z.array(z.enum(EVENT_PARTNER_ROLES)).min(1), eventId: z.string().max(40).nullish() })
export const signUpSchema = z.object({
  name: t(120).min(2), contactName: t(120).min(2), phone: t(20).min(8), email: z.union([z.literal(''), z.string().trim().email().max(120)]).nullish(), address: t(300).nullish(), note: t(800).nullish(),
  logo: z.string().max(1_500_000).nullish(),
})
export const LOGO_MAX = 1_000_000
/** The real type by the first bytes: PNG, JPEG or WebP only (an SVG may carry code). */
export function logoMime(b: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const at = (i: number, ...x: number[]) => x.every((v, n) => b[i + n] === v)
  return at(0, 0x89, 0x50, 0x4e, 0x47) ? 'image/png' : at(0, 0xff, 0xd8, 0xff) ? 'image/jpeg' : at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50) ? 'image/webp' : null
}
