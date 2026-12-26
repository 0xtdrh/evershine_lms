/**
 * Event templates (docs/design-events.md, batch 2: S1251–S1263, S1267) — pure rules, no database.
 * A template is built from pieces on a timeline (S1251), with age copies (S1252), a plan B (S1253), a safety list that must be
 * ticked before the event starts (S1254), costs → a suggested price and the fewest children not to lose (S1255), the tool bag,
 * and preparation tasks with their days (S1171).
 */
import { z } from 'zod'

export const PIECE_KINDS = ['WELCOME', 'ICEBREAK', 'STATION', 'CHALLENGE', 'BREAK', 'SHOW', 'AWARD', 'PHOTO', 'TALK', 'ACTIVITY'] as const
export type PieceKind = (typeof PIECE_KINDS)[number]
/** age copies inside one template (S1252) */
export const AGE_BANDS = ['ALL', '4-6', '7-10', '11+'] as const
export type AgeBand = (typeof AGE_BANDS)[number]
export const GOALS = ['NEW_STUDENTS', 'INCOME', 'NAME', 'OUR_STUDENTS'] as const
export type Goal = (typeof GOALS)[number]
export const SEASONS = ['ANY', 'RAMADAN', 'MIDYEAR', 'SUMMER', 'BACK_TO_SCHOOL', 'WINTER'] as const
export type Season = (typeof SEASONS)[number]
export const PLAN_B_CASES = ['INTERNET', 'RAIN', 'FEW', 'TRAINER_ABSENT', 'POWER', 'OTHER'] as const
export const TEMPLATE_STATUS = ['DRAFT', 'APPROVED', 'ARCHIVED'] as const

const text2 = z.object({ en: z.string().trim().max(300).default(''), ar: z.string().trim().max(300).default('') })
const id = z.string().trim().min(1).max(24)

export const pieceSchema = z.object({
  id,
  kind: z.enum(PIECE_KINDS),
  title: text2,
  minutes: z.number().int().min(1).max(600),
  band: z.enum(AGE_BANDS).default('ALL'),
  /** who runs it: MANAGER | INSTRUCTOR | ASSISTANT | ANY */
  who: z.enum(['MANAGER', 'INSTRUCTOR', 'ASSISTANT', 'ANY']).default('INSTRUCTOR'),
  note: z.string().trim().max(500).optional().nullable(),
})
export type Piece = z.infer<typeof pieceSchema>

export const templateSchema = z.object({
  key: z.string().trim().min(2).max(60).regex(/^[a-z0-9-]+$/).optional(),
  kind: z.string().trim().min(2).max(16),
  titleEn: z.string().trim().min(2).max(120),
  titleAr: z.string().trim().min(2).max(120),
  summaryEn: z.string().trim().max(2000).optional().nullable(),
  summaryAr: z.string().trim().max(2000).optional().nullable(),
  goal: z.enum(GOALS).default('NEW_STUDENTS'),
  season: z.enum(SEASONS).default('ANY'),
  ageFrom: z.number().int().min(2).max(60).optional().nullable(),
  ageTo: z.number().int().min(2).max(60).optional().nullable(),
  seats: z.number().int().min(1).max(2000).optional().nullable(),
  pieces: z.array(pieceSchema).max(60).default([]),
  planB: z.array(z.object({ case: z.enum(PLAN_B_CASES), action: text2 })).max(12).default([]),
  safety: z.array(text2).max(20).default([]),
  costs: z.object({
    perChild: z.array(z.object({ name: z.string().trim().min(1).max(80), amount: z.number().min(0).max(100000) })).max(30).default([]),
    fixed: z.array(z.object({ name: z.string().trim().min(1).max(80), amount: z.number().min(0).max(1000000) })).max(30).default([]),
    /** profit wanted on top of the cost, in % */
    marginPct: z.number().min(0).max(500).default(40),
  }).default({ perChild: [], fixed: [], marginPct: 40 }),
  /** price set by hand; null = use the suggested one */
  price: z.number().min(0).max(100000).optional().nullable(),
  kit: z.array(z.object({ name: z.string().trim().min(1).max(80), qty: z.number().int().min(1).max(1000), perChild: z.boolean().default(false) })).max(60).default([]),
  prep: z.array(z.object({ title: text2, daysBefore: z.number().int().min(0).max(90), role: z.enum(['MANAGER', 'MARKETING', 'SECRETARY', 'INSTRUCTOR']).default('MANAGER') })).max(30).default([]),
  certificate: z.boolean().default(false),
  stamp: z.boolean().default(true),
  /** S1395: a camp of N days in a row; each day may have its own goal (missing = the template's pieces for every day) */
  days: z.number().int().min(1).max(30).default(1),
  dayGoals: z.array(text2).max(30).default([]),
}).refine((v) => v.ageFrom == null || v.ageTo == null || v.ageFrom <= v.ageTo, { message: 'Age from must be before age to · السن «من» لازم يبقى قبل «لحد»', path: ['ageTo'] })
export type TemplateInput = z.infer<typeof templateSchema>

/** The minutes of the day for one age copy (pieces of ALL + that band). */
export function minutesOf(pieces: Piece[], band: AgeBand = 'ALL') {
  return pieces.filter((p) => p.band === 'ALL' || p.band === band).reduce((s, p) => s + p.minutes, 0)
}

/** The age copies a template has (S1252): ALL when none of its pieces is for a band. */
export function bandsOf(pieces: Piece[]): AgeBand[] {
  const b = [...new Set(pieces.map((p) => p.band).filter((x) => x !== 'ALL'))] as AgeBand[]
  return b.length ? AGE_BANDS.filter((x) => b.includes(x)) : ['ALL']
}

/** The band of a child of this age. */
export function bandOfAge(age: number | null): AgeBand {
  if (age == null) return 'ALL'
  return age <= 6 ? '4-6' : age <= 10 ? '7-10' : '11+'
}

/** Children split by age copy (S1252): only the bands the template has; others go to the nearest one. */
export function splitByBand(ages: (number | null)[], bands: AgeBand[]) {
  const out: Record<string, number> = {}
  for (const a of ages) {
    let b = bandOfAge(a)
    if (!bands.includes(b)) b = bands.includes('ALL') ? 'ALL' : bands[a != null && a <= 6 ? 0 : bands.length - 1]
    out[b] = (out[b] ?? 0) + 1
  }
  return out
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Cost of one child and the suggested price (S1255). The fixed costs are spread over `kids` (the template's seats, else 10);
 * suggested = cost × (1 + margin), rounded UP to 5 EGP. breakEven = the fewest children so the price covers every cost
 * (null when the price does not even cover the child's own cost).
 */
export function costing(c: TemplateInput['costs'], kids: number | null | undefined, price?: number | null) {
  const perChild = r2(c.perChild.reduce((s, x) => s + x.amount, 0))
  const fixed = r2(c.fixed.reduce((s, x) => s + x.amount, 0))
  const n = Math.max(1, kids ?? 10)
  const costPerChild = r2(perChild + fixed / n)
  const suggested = Math.ceil((costPerChild * (1 + c.marginPct / 100)) / 5) * 5
  const p = price ?? suggested
  const breakEven = p > perChild ? Math.ceil(fixed / (p - perChild)) || (fixed === 0 ? 1 : null) : null
  return { perChild, fixed, costPerChild, suggested, price: p, breakEven, profitAtSeats: r2(p * n - perChild * n - fixed) }
}

/** What is missing for a template to be complete (S1260) — keys, shown as words on the screen. */
export const MISSING_KEYS = ['summary', 'pieces', 'ages', 'price', 'safety', 'planB', 'prep', 'kit'] as const
export function missingOf(t: TemplateInput): (typeof MISSING_KEYS)[number][] {
  const m: (typeof MISSING_KEYS)[number][] = []
  if (!t.summaryAr?.trim()) m.push('summary')
  if (t.pieces.length < 3) m.push('pieces')
  if (t.ageFrom == null && t.ageTo == null) m.push('ages')
  if (t.price == null && !t.costs.perChild.length && !t.costs.fixed.length) m.push('price')
  if (!t.safety.length) m.push('safety')
  if (!t.planB.length) m.push('planB')
  if (!t.prep.length) m.push('prep')
  if (!t.kit.length) m.push('kit')
  return m
}
export const completeness = (t: TemplateInput) => Math.round(((MISSING_KEYS.length - missingOf(t).length) / MISSING_KEYS.length) * 100)

/** HH:MM + minutes. */
export function addMinutes(hhmm: string, minutes: number) {
  const [h, m] = hhmm.split(':').map(Number)
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/** The run sheet (S1263): each piece of one age copy with its start and end, from the event's start. */
export function runSheet(pieces: Piece[], start: string, band: AgeBand = 'ALL') {
  let at = 0
  return pieces.filter((p) => p.band === 'ALL' || p.band === band).map((p) => {
    const row = { ...p, from: addMinutes(start, at), to: addMinutes(start, at + p.minutes), offset: at }
    at += p.minutes
    return row
  })
}

/** The piece running now (or the next one), minutes since the start → index; -1 = not started, pieces.length = over. */
export function pieceAt(sheet: { offset: number; minutes?: number }[], minutesSinceStart: number) {
  if (minutesSinceStart < 0) return -1
  const i = sheet.findIndex((p) => minutesSinceStart < p.offset + (p.minutes ?? 0))
  return i === -1 ? sheet.length : i
}

/** S1387: the marketing plan makes its own «announce it» task (with the design and the text ready), so the template's one is left out. */
export const isAnnouncement = (p: { role?: string; title?: { en?: string; ar?: string } }) => p.role === 'MARKETING' && (/إعلان|اعلان|أعلن|اعلن/.test(p.title?.ar ?? '') || /\bannounce/i.test(p.title?.en ?? ''))
/** The preparation tasks of an event on its first day (S1171): the day of each; one already past is moved to today. */
export function prepDates(prep: TemplateInput['prep'], firstDay: string, today: string) {
  return prep.map((p) => {
    const d = new Date(`${firstDay}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - p.daysBefore)
    const due = d.toISOString().slice(0, 10)
    return { ...p, due: due < today ? today : due, late: due < today }
  })
}

/**
 * Season dates (S1258): the next start of a season on or after `today` (YYYY-MM-DD, Cairo). Ramadan moves every year
 * (the first day as announced in Egypt; add a year here when it is known).
 */
const RAMADAN: Record<number, string> = { 2026: '2026-02-18', 2027: '2027-02-08', 2028: '2028-01-28', 2029: '2029-01-16', 2030: '2030-01-05' }
export function nextSeasonStart(season: Season, today: string): string | null {
  if (season === 'ANY') return null
  const y = Number(today.slice(0, 4))
  const fixed = (yy: number) => season === 'MIDYEAR' ? `${yy}-01-24` : season === 'SUMMER' ? `${yy}-06-20` : season === 'BACK_TO_SCHOOL' ? `${yy}-09-15` : season === 'WINTER' ? `${yy}-12-20` : RAMADAN[yy] ?? null
  for (const yy of [y, y + 1]) { const d = fixed(yy); if (d && d >= today) return d }
  return null
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

/**
 * «Help me choose» (S1238): a score for each template from the goal, the age and the budget per child, then its own numbers
 * (rating, families who joined after). Higher = better; templates whose age does not fit are left out.
 */
export interface ChooseInput { goal?: Goal | null; age?: number | null; budget?: number | null }
export interface TemplateStats { events: number; rating: number | null; joinedAfter: number; came: number }
export function chooseScore(t: { goal: string; ageFrom: number | null; ageTo: number | null; status: string; costPerChild: number }, s: TemplateStats, q: ChooseInput): number | null {
  if (q.age != null && ((t.ageFrom != null && q.age < t.ageFrom) || (t.ageTo != null && q.age > t.ageTo))) return null
  let score = 0
  if (q.goal && t.goal === q.goal) score += 50
  if (q.budget != null) score += t.costPerChild <= q.budget ? 20 : -30
  if (t.status === 'APPROVED') score += 10
  if (s.rating != null) score += (s.rating - 3) * 5
  if (s.came > 0) score += Math.min(15, Math.round((s.joinedAfter / s.came) * 30))
  return score
}

/** S1395: the days of an event made from a template — N days in a row from the first one; a camp's last day is the families' show. */
export function templateDays(first: string, start: string, end: string, v: Pick<TemplateInput, 'days' | 'dayGoals' | 'kind'>) {
  const n = Math.max(1, Math.min(30, v.days || 1))
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(`${first}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + i)
    const g = v.dayGoals[i]
    const goal = g ? (g.ar || g.en || '').trim() : ''
    return { date: d.toISOString().slice(0, 10), start, end, isShow: n > 1 && v.kind === 'CAMP' && i === n - 1, ...(goal ? { plan: { goal, pieces: [] } } : {}) }
  })
}
/** Built-in camps saved before S1395 had no number of days. */
export const READY_DAYS: Record<string, number> = { 'summer-camp-5-days': 5, 'winter-camp-3-days': 3 }

/** Copy of a template's key: «summer-camp» → «summer-camp-2» (S1224). */
export function nextKey(key: string, taken: string[]) {
  const base = key.replace(/-\d+$/, '')
  for (let n = 2; n < 1000; n++) { const k = `${base}-${n}`.slice(0, 60); if (!taken.includes(k)) return k }
  return `${base}-${Date.now()}`.slice(0, 60)
}
