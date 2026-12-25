/**
 * Schools board (S1293, S1726–S1731, S1743–S1750, S1817 — owner 21/12) — pure rules: the stage of a school from what really
 * happened, «worth a contract?», the next step, the «no workshop for a long time» reminder. Engine: ./board.ts.
 * Design: docs/design-schools-board.md. Tests: tests/schools-board.test.ts.
 */
import { z } from 'zod'
import { realDay } from '@/lib/validation/day'

const YMD = realDay()

export const STAGES = ['INTERESTED', 'TALKING', 'WORKSHOP', 'BOOKED', 'OFFER', 'AGREED', 'WORKING'] as const
export type SchoolStage = (typeof STAGES)[number]
export const STAGE_TEXT: Record<SchoolStage, { en: string; ar: string }> = {
  INTERESTED: { en: 'Interested', ar: 'مهتمة' }, TALKING: { en: 'Talking', ar: 'بنتكلم' }, WORKSHOP: { en: 'Workshop', ar: 'ورشة' },
  BOOKED: { en: 'Children booked', ar: 'أطفال حجزوا' }, OFFER: { en: 'Price offer', ar: 'عرض سعر' }, AGREED: { en: 'Agreed', ar: 'اتفقنا' }, WORKING: { en: 'Working partner', ar: 'شريك شغّال' },
}
/** OPEN = we work on it; the others leave the pipeline (still listed under their filter) */
export type SchoolState = 'OPEN' | 'NOT_NOW' | 'LOST' | 'STOPPED'
export const STATE_TEXT: Record<SchoolState, { en: string; ar: string }> = {
  OPEN: { en: 'Open', ar: 'شغالين عليها' }, NOT_NOW: { en: 'Not now', ar: 'مش دلوقتي' }, LOST: { en: 'Lost', ar: 'خسرناها' }, STOPPED: { en: 'Stopped', ar: 'واقفة' },
}

export const boardSettingsSchema = z.object({
  /** S1728 / S1817: worth a contract when this many children paid … */
  worthPaid: z.number().int().min(1).max(500).default(10),
  /** … or this share of the ones who came paid (only from `worthMinCame` children, else 1 of 2 = 50%) */
  worthPct: z.number().int().min(1).max(100).default(20),
  worthMinCame: z.number().int().min(1).max(500).default(10),
  /** S1730: days with no workshop before the reminder (0 = off) */
  quietDays: z.number().int().min(0).max(365).default(60),
  /** S1731: the weekly summary: on / which day (0 = Sunday) */
  weekly: z.boolean().default(true),
  weeklyDay: z.number().int().min(0).max(6).default(0),
})
export type BoardSettings = z.infer<typeof boardSettingsSchema>
export const DEFAULT_BOARD: BoardSettings = boardSettingsSchema.parse({})

export const badTimeSchema = z.object({ from: YMD, to: YMD, label: z.string().trim().max(60).default('') }).refine((b) => b.to >= b.from, { message: 'The end is before the start · النهاية قبل البداية' })
export type BadTime = z.infer<typeof badTimeSchema>
export const readBadTimes = (v: unknown): BadTime[] => { const r = z.array(badTimeSchema).max(12).safeParse(v); return r.success ? r.data : [] }

/** What staff set for a school (SchoolDesk). */
export interface DeskSet { id: string; contactId: string | null; partnerId: string | null; schoolId: string | null; codeBatch: string | null; eventIds: unknown; target: number | null; badTimes: unknown; quietUntil: string | null }
export const EMPTY_DESK = { schoolId: null, codeBatch: null, target: null, quietUntil: null } as const
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
/**
 * The settings of one school. A file that joined a partner (or was renamed to a school that is here already) brings its own: the
 * partner's come first, what it does not have comes from the file. A partner's settings are never also those of a file that left it.
 */
export function deskFor<D extends DeskSet>(desks: D[], partnerId: string | null, contactIds: string[], partners: Set<string>): { desk: D | null; others: string[]; otherCodes: string[] } {
  const own = desks.filter((d) => (d.partnerId && partners.has(d.partnerId) ? d.partnerId === partnerId : !!d.contactId && contactIds.includes(d.contactId)))
    .sort((a, b) => Number(b.partnerId === partnerId && !!partnerId) - Number(a.partnerId === partnerId && !!partnerId))
  if (own.length < 2) return { desk: own[0] ?? null, others: [], otherCodes: [] }
  const pick = <K extends 'schoolId' | 'codeBatch' | 'target' | 'quietUntil'>(k: K) => own.find((d) => d[k] != null)?.[k] ?? null
  return {
    desk: { ...own[0], schoolId: pick('schoolId'), codeBatch: pick('codeBatch'), target: pick('target'), quietUntil: pick('quietUntil'), eventIds: [...new Set(own.flatMap((d) => list(d.eventIds)))], badTimes: own.map((d) => list(d.badTimes)).find((b) => b.length) ?? [] } as D,
    others: own.slice(1).map((d) => d.id),
    otherCodes: [...new Set(own.flatMap((d) => (d.codeBatch && d.codeBatch !== pick('codeBatch') ? [d.codeBatch] : [])))],
  }
}

export interface SchoolFacts {
  /** the CRM file: OPEN | NOT_NOW | LOST | WON; null = no file (a partner added by hand) */
  crm: string | null
  contacted: boolean
  lastContactDays: number | null
  /** days since the school entered the system */
  ageDays: number
  workshops: { done: number; next: string | null; lastDaysAgo: number | null }
  hasCode: boolean
  came: number; usedCode: number; booked: number; paid: number
  offer: { status: 'SENT' | 'ACCEPTED' | 'DECLINED'; days: number; validUntil: string | null } | null
  dealWon: boolean
  partner: { active: boolean; signed: boolean; activeGroups: number; contractDaysLeft: number | null } | null
}

/** The furthest thing that really happened (nobody moves a school by hand). */
export function stageOf(f: SchoolFacts): SchoolStage {
  if (f.partner && f.partner.activeGroups > 0) return 'WORKING'
  if (f.partner || f.dealWon || f.offer?.status === 'ACCEPTED') return 'AGREED'
  if (f.offer?.status === 'SENT') return 'OFFER'
  if (f.booked > 0) return 'BOOKED'
  if (f.workshops.done > 0 || f.workshops.next) return 'WORKSHOP'
  return f.contacted ? 'TALKING' : 'INTERESTED'
}

export function stateOf(f: SchoolFacts): SchoolState {
  if (f.partner) return f.partner.active ? 'OPEN' : 'STOPPED'
  return f.crm === 'LOST' ? 'LOST' : f.crm === 'NOT_NOW' ? 'NOT_NOW' : 'OPEN'
}

export const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null)

export interface Worth { level: 'YES' | 'CLOSE' | 'NO'; paid: number; pct: number | null; need: number }
/** S1728: worth a contract? null = it already agreed (or left). `need` = paying children still missing for the number rule. */
export function worthOf(f: SchoolFacts, s: BoardSettings): Worth | null {
  if (f.partner || f.dealWon || f.offer?.status === 'ACCEPTED' || stateOf(f) !== 'OPEN') return null
  // a child who came by the code only was never at the workshop: the share counts whoever we reached
  const reached = Math.max(f.came, f.booked, f.paid), pct = share(f.paid, reached)
  const yes = f.paid >= s.worthPaid || (f.paid > 0 && reached >= s.worthMinCame && pct! >= s.worthPct)
  const need = Math.max(0, s.worthPaid - f.paid)
  return { level: yes ? 'YES' : f.paid > 0 && f.paid >= s.worthPaid * 0.6 ? 'CLOSE' : 'NO', paid: f.paid, pct, need }
}

const inBadTime = (day: string, bad: BadTime[]) => bad.some((b) => day >= b.from && day <= b.to)

/** S1730: this school needs a workshop now: none for `quietDays` (or never, since it came), none planned, and it is not agreed yet. */
export function needsWorkshop(f: SchoolFacts, s: BoardSettings, today: string, bad: BadTime[], quietUntil: string | null): boolean {
  if (!s.quietDays || stateOf(f) !== 'OPEN' || f.workshops.next) return false
  if (['OFFER', 'AGREED', 'WORKING'].includes(stageOf(f))) return false
  if (inBadTime(today, bad) || (quietUntil && quietUntil >= today)) return false
  return (f.workshops.lastDaysAgo ?? f.ageDays) >= s.quietDays
}

export type StepKey = 'CALL' | 'FOLLOW' | 'PLAN_WORKSHOP' | 'WORKSHOP_SOON' | 'MAKE_CODE' | 'SEND_OFFER' | 'CHASE_OFFER' | 'OFFER_ENDED' | 'OFFER_REFUSED' | 'MAKE_PARTNER' | 'SIGN' | 'OPEN_GROUP' | 'RENEW' | 'NONE'
export interface Step { key: StepKey; en: string; ar: string; urgent: boolean }
const step = (key: StepKey, en: string, ar: string, urgent = false): Step => ({ key, en, ar, urgent })

/** The one next thing to do with this school. */
export function nextStepOf(f: SchoolFacts, s: BoardSettings, today: string, bad: BadTime[], quietUntil: string | null): Step {
  const none = step('NONE', 'Nothing now', 'مفيش حاجة دلوقتي')
  if (stateOf(f) !== 'OPEN') return none
  if (f.partner) {
    if (!f.partner.signed) return step('SIGN', 'Sign the contract', 'مضّوا العقد', true)
    if (!f.partner.activeGroups) return step('OPEN_GROUP', 'Open the first group', 'افتح أول جروب', true)
    const d = f.partner.contractDaysLeft
    return d != null && d <= 30 ? step('RENEW', d < 0 ? 'The contract ended: renew it' : 'The contract ends soon: renew it', d < 0 ? 'العقد خلص: جدّده' : 'العقد قرّب يخلص: جدّده', true) : none
  }
  if (f.offer?.status === 'ACCEPTED' || f.dealWon) return step('MAKE_PARTNER', 'They agreed: make it a partner', 'وافقوا: خلّيها شريك', true)
  if (f.offer?.status === 'SENT') {
    if (f.offer.validUntil && f.offer.validUntil < today) return step('OFFER_ENDED', 'The offer ended: send a new one', 'العرض خلص: ابعت واحد جديد', true)
    return f.offer.days >= 3 ? step('CHASE_OFFER', 'Ask about the offer', 'اسأل على العرض', true) : step('NONE', 'Waiting for the answer to the offer', 'مستنيين الرد على العرض')
  }
  if (!f.contacted) return step('CALL', 'First call', 'أول مكالمة', true)
  if (worthOf(f, s)?.level === 'YES') return f.offer?.status === 'DECLINED' ? step('OFFER_REFUSED', 'They refused the offer: talk and send another', 'رفضوا العرض: اتكلموا وابعت غيره', true) : step('SEND_OFFER', 'Worth a contract: send a price offer', 'تستاهل عقد: ابعت عرض سعر', true)
  if (f.workshops.next) return f.hasCode ? step('WORKSHOP_SOON', 'The workshop is planned', 'الورشة متحددة') : step('MAKE_CODE', 'Make the school’s code before the workshop', 'اعمل كود المدرسة قبل الورشة')
  if (f.workshops.done && !f.hasCode && (f.workshops.lastDaysAgo ?? 999) <= 14) return step('MAKE_CODE', 'Give the families a code for this school', 'ادّي العيلات كود المدرسة')
  if (needsWorkshop(f, s, today, bad, quietUntil)) return step('PLAN_WORKSHOP', f.workshops.done ? 'No workshop for a long time: plan one' : 'No workshop yet: plan one', f.workshops.done ? 'مفيش ورشة من زمان: حدّد واحدة' : 'لسه مفيش ورشة: حدّد واحدة')
  if (f.lastContactDays != null && f.lastContactDays > 7 && !f.workshops.done) return step('FOLLOW', 'No contact for a week: follow up', 'أسبوع من غير تواصل: تابعهم')
  if (!f.workshops.done && !inBadTime(today, bad)) return step('PLAN_WORKSHOP', 'Agree on a workshop day', 'اتفقوا على يوم ورشة')
  return none
}

// ── who belongs to a school ─────────────────────────────────────────────────

/** A family reached by a school: the workshop it came to, the code it used, the link it joined by. */
export interface Touch { school: string; family: string; at: number }
/** One family = one school: the first that reached it. */
export function firstTouch(touches: Touch[]): Map<string, Touch> {
  const out = new Map<string, Touch>()
  for (const t of touches) { const old = out.get(t.family); if (!old || t.at < old.at) out.set(t.family, t) }
  return out
}

export interface Life { start: number; active: boolean }
/** Of the children who started at least 90 days ago, how many still learn. */
export function stayed(lives: Life[], now: number): { stayed: number; of: number } {
  const old = lives.filter((l) => now - l.start >= 90 * 86_400_000)
  return { stayed: old.filter((l) => l.active).length, of: old.length }
}

/** S1749: net = money of its children − the cost of its workshops; cost of one paying child. */
export function resultOf(income: number, cost: number, paid: number) {
  const r2 = (n: number) => Math.round(n * 100) / 100
  return { income: r2(income), cost: r2(cost), net: r2(income - cost), perPaying: paid ? r2(cost / paid) : null }
}

/** S1729: the month of the year whose workshops brought the most booking children per workshop (from 2 workshops on). */
export function bestMonth(rows: { date: string; came: number }[]): { month: number; came: number; workshops: number } | null {
  const by = new Map<number, { came: number; n: number }>()
  for (const r of rows) { const m = Number(r.date.slice(5, 7)), x = by.get(m) ?? { came: 0, n: 0 }; x.came += r.came; x.n++; by.set(m, x) }
  const best = [...by.entries()].map(([month, x]) => ({ month, came: Math.round(x.came / x.n), workshops: x.n })).sort((a, b) => b.came - a.came)[0]
  return rows.length >= 2 && best?.came ? best : null
}
