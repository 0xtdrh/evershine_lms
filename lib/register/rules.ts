/**
 * Item 6 batch 6-1-ب (owner 1/12): registration in 3 screens — «who?» → «what and when?» → «confirm». Pure rules.
 * Owner decisions (1/12):
 *  1. suggestion order: groups that suit the age + level WITH a free seat, the soonest first → live online → recorded →
 *     the waiting list when nothing has a seat;
 *  2. the FULL date of birth (3 easy pickers: day / month / year);
 *  3. brothers and sisters: the same group automatically when they share the level and the group has seats for all;
 *     the family may choose «separate groups»;
 *  4. «pay at the branch»: the seat is held 48 WORKING hours (reminder after 24 h — the booking reminders), editable.
 * Tests: tests/register-rules.test.ts.
 */
import { healthNote } from '@/lib/validation/health'
import { z } from 'zod'
import { DEFAULT_HOURS, addWorkingHours, type WorkHours } from '@/lib/crm/journey'
import { realDay } from '@/lib/validation/day'

// ── the cards of screen 2 ────────────────────────────────────────────────────

export type Slot = { dayOfWeek: number; time: string }
export type Card = {
  key: string
  slug: string; title: { en: string; ar: string }; levelId: string; levelName: string; course: string; perMonth: boolean
  mode: 'BRANCH' | 'ONLINE' | 'RECORDED'
  groupId: string | null; groupName: string | null; campusId: string | null; campusName: string | null
  /** a partner's place open to the public (owner 6/12) — the card says so */
  partnerPlace?: boolean
  slots: Slot[]; startDate: string | null; nextSession: string | null
  free: number | null; full: boolean; price: number | null
  plan?: 'ONE_TIME' | 'SUBSCRIPTION' | null; days?: number | null
  /** no seat anywhere for this course: join the waiting list of the soonest group */
  waiting?: boolean
  /** d4 (owner 6/12): why this card is offered — one short tag (cardReason) */
  reason?: CardReason | null
  /** S426: first name (+ photo when switched on) — only for a signed-in family / the desk, never a visitor */
  instructor?: { firstName: string; photoUrl: string | null } | null
  /** S2549: nobody wrote which ages this course is for: never offered as «suits the age», and never picked for the family */
  ageUnknown?: boolean
  /** S432: the group takes the fee in parts (ClassSection.installmentsAllowed) */
  installments?: boolean
  /** S2744: the packages offered in this group (empty = none) */
  packages?: import('@/lib/family-packages/engine').PackageOffer[]
}

/** The first session on or after today (YYYY-MM-DD), from the weekly slots and the group's start day. */
export function nextSessionOf(slots: Slot[], startDate: string | null, today: string, nowHm?: string): string | null {
  if (!slots.length) return startDate && startDate >= today ? startDate : null
  const from = startDate && startDate > today ? startDate : today
  const d = new Date(`${from}T00:00:00Z`)
  for (let i = 0; i < 14; i++) {
    const day = new Date(d.getTime() + i * 86_400_000)
    const ymd = day.toISOString().slice(0, 10)
    // final test 12/12 (RG01): a session of TODAY that already started is not «the next one» (Cairo time)
    if (slots.some((s) => s.dayOfWeek === day.getUTCDay() && !(nowHm && ymd === today && s.time <= nowHm))) return ymd
  }
  return null
}

const MODE_ORDER: Record<Card['mode'], number> = { BRANCH: 0, ONLINE: 1, RECORDED: 2 }

/** A card someone can really take now: recorded, or a group that is not full (a waiting-list card is not a seat). */
export const hasSeat = (c: Pick<Card, 'mode' | 'full' | 'free' | 'waiting'>) => !c.waiting && (c.mode === 'RECORDED' || (!c.full && (c.free == null || c.free > 0)))

/** Owner order: has a seat → branch (the chosen one when given) → online → recorded → the soonest → the cheapest. */
export function rankCards(cards: Card[], prefs: { campusId?: string | null } = {}): Card[] {
  const seat = (c: Card) => (c.mode === 'RECORDED' || (!c.full && (c.free == null || c.free > 0)) ? 0 : 1)
  const place = (c: Card) => (prefs.campusId && c.mode === 'BRANCH' ? (c.campusId === prefs.campusId ? 0 : 1) : 0)
  return [...cards].sort((a, b) =>
    seat(a) - seat(b) || place(a) - place(b) || MODE_ORDER[a.mode] - MODE_ORDER[b.mode] ||
    (a.nextSession ?? '9999').localeCompare(b.nextSession ?? '9999') || (a.price ?? 1e9) - (b.price ?? 1e9))
}

/** The 3 ready cards (only cards with a seat): the best per course first (so three different courses when there are), then more of
 *  the best course; nothing with a seat → the waiting-list card. A full group is never offered as ready. */
export function topCards(all: Card[], n = 3): Card[] {
  const ranked = [...all.filter((c) => !c.ageUnknown), ...all.filter((c) => c.ageUnknown)] // S2549: a course with no ages comes last
  const out: Card[] = []
  for (const c of ranked) if (out.length < n && !out.some((x) => x.slug === c.slug) && hasSeat(c)) out.push(c)
  for (const c of ranked) if (out.length < n && !out.includes(c) && hasSeat(c)) out.push(c)
  if (!out.length) { const w = ranked.find((c) => c.waiting); if (w) out.push(w) }
  return out
}

/** The card chosen for the family before it touches anything: never one whose ages are unknown (a girl of 6 got her brother's group of 15). */
export const readyPick = (top: Card[], askedForIt = false): Card | null => (top[0] && (askedForIt || !top[0].ageUnknown) ? top[0] : null)

/** Brothers and sisters: a group every child can join (same level, seats for all), the soonest first; null = none. */
export function commonGroup(perChild: Card[][]): Card | null {
  if (perChild.length < 2) return null
  const need = perChild.length
  const first = perChild[0].filter((c) => !c.ageUnknown && c.groupId && c.mode !== 'RECORDED' && !c.full && (c.free == null || c.free >= need))
  const ok = first.filter((c) => perChild.slice(1).every((list) => list.some((x) => x.groupId === c.groupId)))
  return rankCards(ok)[0] ?? null
}

// ── the hold for «pay at the branch» ─────────────────────────────────────────

export const BRANCH_HOLD_WORKING_HOURS = 48

/** Calendar hours from now until N working hours later (the booking engine takes plain hours). */
export function branchHoldHours(now: Date, workingHours = BRANCH_HOLD_WORKING_HOURS, wh: WorkHours = DEFAULT_HOURS): number {
  const end = addWorkingHours(now, workingHours, wh)
  return Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 3_600_000))
}

// ── the date of birth from 3 pickers ─────────────────────────────────────────

export function dobFrom(day: number, month: number, year: number): string | null {
  if (!day || !month || !year) return null
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
  return d.toISOString().slice(0, 10)
}

// ── what the 3 screens send ──────────────────────────────────────────────────

const name = z.string().trim().min(2).max(60)
const day = realDay().refine((v) => { const d = new Date(`${v}T00:00:00Z`); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v }, 'Not a real date · التاريخ ده مش موجود')

export const childSchema = z.object({
  /** an existing child of the family (signed-in family or staff) */
  person: z.string().min(3).max(60).nullish(),
  firstName: name.optional(), lastName: z.string().trim().max(60).nullish(), dob: day.optional(), gender: z.enum(['MALE', 'FEMALE']).optional(), health: healthNote,
}).refine((c) => !!c.person || (!!c.firstName && !!c.dob && !!c.gender), { message: 'Name, birthday and gender · الاسم وتاريخ الميلاد والنوع' })

export const choiceSchema = z.object({
  child: z.number().int().min(0).max(5),
  slug: z.string().min(1).max(60),
  mode: z.enum(['BRANCH', 'ONLINE', 'RECORDED']),
  groupId: z.string().max(40).nullish(),
  campusId: z.string().max(40).nullish(),
  plan: z.enum(['SUBSCRIPTION', 'ONE_TIME']).nullish(),
  experience: z.enum(['NEW', 'BEFORE']).nullish(),
  /** S2744: the package he chose in this group, by the month or the whole level at once */
  packageId: z.string().max(40).nullish(),
  packagePlan: z.enum(['MONTH', 'LEVEL']).nullish(),
})

export const registerSchema = z.object({
  parent: z.object({
    firstName: name, lastName: name, phone: z.string().trim().min(8).max(30),
    email: z.string().trim().toLowerCase().email().max(160).nullish().or(z.literal('')),
    city: z.string().trim().max(60).nullish(),
    who: z.enum(['PARENT', 'SELF']).default('PARENT'),
  }).optional(),
  children: z.array(childSchema).min(1).max(6),
  choices: z.array(choiceSchema).max(6),
  /** S1106 (owner 16/12): the branch desk — these children (by index) get One-to-One instead of a group course */
  oneToOne: z.array(z.number().int().min(0).max(5)).max(6).optional(),
  pay: z.enum(['BRANCH', 'ACCOUNT']).default('BRANCH'),
  /** 6-8: the browser visit of this registration (funnel) */
  sid: z.string().max(40).nullish(),
  /** the branch desk: a family it already found by mobile */
  guardianId: z.string().max(40).nullish(),
  code: z.string().trim().max(40).nullish(),
  source: z.string().trim().max(40).nullish(),
  agree: z.literal(true),
  /** S419 (د4): «someone recommended us?» — a TN-REF code or the referrer's mobile; linked when the child becomes a student */
  referredBy: z.string().trim().max(40).nullish(),
}).superRefine((v, ctx) => {
  v.choices.forEach((c, i) => { if (c.child >= v.children.length) ctx.addIssue({ code: 'custom', path: ['choices', i], message: 'Which child? · أنهي طفل؟' }) })
  const solo = new Set(v.oneToOne ?? [])
  ;[...solo].forEach((c) => { if (c >= v.children.length) ctx.addIssue({ code: 'custom', path: ['oneToOne'], message: 'Which child? · أنهي طفل؟' }) })
  v.children.forEach((_, i) => { if (!solo.has(i) && !v.choices.some((c) => c.child === i)) ctx.addIssue({ code: 'custom', path: ['children', i], message: 'Choose a course for each child · اختار كورس لكل طفل' }) })
  v.choices.forEach((c, i) => { if (solo.has(c.child)) ctx.addIssue({ code: 'custom', path: ['choices', i], message: 'One-to-One or a course, not both · One-to-One أو كورس، مش الاتنين' }) })
})
export type RegisterInput = z.infer<typeof registerSchema>

// ── d4 (owner 6/12): «why this one?» + real seat numbers ─────────────────────

export type CardReason = 'SIBLING' | 'MY_BRANCH' | 'SOONEST' | 'FROM_HOME' | 'ANY_TIME'
export const REASON_TEXT: Record<CardReason, { en: string; ar: string }> = {
  SIBLING: { en: 'Same group as the brother / sister', ar: 'مع أخوه أو أخته' },
  MY_BRANCH: { en: 'In your branch', ar: 'في فرعك' },
  SOONEST: { en: 'Soonest start', ar: 'أقرب ميعاد' },
  FROM_HOME: { en: 'From home', ar: 'من البيت' },
  ANY_TIME: { en: 'Any time you like', ar: 'في الوقت اللي يناسبك' },
}

/** One honest reason per card (the first that is true): a sibling learns in it → the family's branch → the soonest start → online → recorded. */
export function cardReason(c: Card, ctx: { siblingGroupIds?: string[]; campusId?: string | null; soonest?: string | null }): CardReason | null {
  if (!hasSeat(c)) return null
  if (c.groupId && ctx.siblingGroupIds?.includes(c.groupId)) return 'SIBLING'
  if (c.mode === 'BRANCH' && ctx.campusId && c.campusId === ctx.campusId) return 'MY_BRANCH'
  if (c.mode !== 'RECORDED' && c.nextSession && ctx.soonest && c.nextSession === ctx.soonest) return 'SOONEST'
  if (c.mode === 'ONLINE') return 'FROM_HOME'
  if (c.mode === 'RECORDED') return 'ANY_TIME'
  return null
}

/** Puts the reasons on the cards; «soonest» = the earliest start among the cards that have a seat. */
export function withReasons(cards: Card[], ctx: { siblingGroupIds?: string[]; campusId?: string | null }): Card[] {
  const soonest = cards.filter((c) => hasSeat(c) && c.mode !== 'RECORDED' && c.nextSession).map((c) => c.nextSession!).sort()[0] ?? null
  return cards.map((c) => ({ ...c, reason: cardReason(c, { ...ctx, soonest }) }))
}

/** S431: a seat count is shown only when it is real and small (1–3), with the right Arabic form; otherwise nothing. */
export function seatsLeftText(free: number | null): { en: string; ar: string } | null {
  if (free == null || free < 1 || free > 3) return null
  if (free === 1) return { en: '1 seat left', ar: 'فاضل مكان واحد' }
  if (free === 2) return { en: '2 seats left', ar: 'فاضل مكانين' }
  return { en: '3 seats left', ar: 'فاضل 3 أماكن' }
}

// ── S432 (owner 6/12): how a family may pay depends on what it picked ───────

export type PayChoice = 'BRANCH' | 'ACCOUNT'
/** A family pays from its account (wallet / invoice) always; «pay at the branch» only when every pick is a branch group.
 *  The desk is at the branch: BRANCH first; S1107 (owner 16/12): or from the family's account (wallet pays at once when it
 *  has the balance, otherwise the family pays the invoice from its account). */
export function payChoices(who: 'FAMILY' | 'STAFF', picks: Pick<Card, 'mode'>[]): PayChoice[] {
  if (who === 'STAFF') return ['BRANCH', 'ACCOUNT']
  return picks.length && picks.every((c) => c.mode === 'BRANCH') ? ['BRANCH', 'ACCOUNT'] : ['ACCOUNT']
}
