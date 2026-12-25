/**
 * Item 6 batch 6-4 (owner 1/12): the CRM rules for families / students — pure. Nobody moves a family by hand: the
 * journey follows what really happened; the 🔥 interest grows with each action and fades with time; «the next step»
 * says what the staff member should do now; the first contact is due 2 WORKING hours after a family arrives.
 * Tests: tests/crm-journey.test.ts.
 */
import { SOURCE_LABEL, type VisitSource } from '../site/visit-rules'
import { cairoOffsetHours } from '../dates/cairo'

// ── the journey (it follows real events) ────────────────────────────────────

export const STAGES = ['KNOWN', 'TRIED', 'CHOSEN', 'WAITING', 'BOOKED', 'JOINED', 'FIRST_MONTH', 'CONTINUED'] as const
export type Stage = (typeof STAGES)[number]
export const STAGE_TEXT: Record<Stage, [string, string]> = {
  KNOWN: ['Got to know us', 'اتعرّفوا علينا'],
  TRIED: ['Tried', 'جرّبوا'],
  CHOSEN: ['Track and level set', 'اتحدد المسار والمستوى'],
  WAITING: ['Waiting for a seat', 'مستنيين مكان'],
  BOOKED: ['Booked', 'حجزوا'],
  JOINED: ['Joined a group', 'دخلوا الجروب'],
  FIRST_MONTH: ['First month done', 'عدّى أول شهر'],
  CONTINUED: ['Continued', 'كمّلوا'],
}

/** What happened, newest last. Kinds that move the journey are listed; others only count for the 🔥. */
export type JourneyEvent = { kind: EventKind; at: Date }
export const EVENT_KINDS = [
  'FORM', 'VISIT', 'CALL', 'WHATSAPP', 'REPLY',
  'GIFT_START', 'GIFT_LESSON', 'GIFT_DONE', 'DEMO_DONE', 'EVENT_CAME', 'TEST_DONE',
  'LEVEL_SET', 'QUEUED', 'BOOKED', 'PAID', 'FIRST_SESSION', 'MONTH_DONE', 'RENEWED',
] as const
export type EventKind = (typeof EVENT_KINDS)[number]

const MOVES: Partial<Record<EventKind, Stage>> = {
  GIFT_START: 'TRIED', GIFT_LESSON: 'TRIED', GIFT_DONE: 'TRIED', DEMO_DONE: 'TRIED', EVENT_CAME: 'TRIED', TEST_DONE: 'CHOSEN',
  LEVEL_SET: 'CHOSEN', QUEUED: 'WAITING', BOOKED: 'BOOKED', PAID: 'JOINED', FIRST_SESSION: 'JOINED', MONTH_DONE: 'FIRST_MONTH', RENEWED: 'CONTINUED',
}

/** The furthest stage reached (a stage never goes back by itself). */
export function stageOf(events: JourneyEvent[]): Stage {
  let i = 0
  for (const e of events) { const s = MOVES[e.kind]; if (s) i = Math.max(i, STAGES.indexOf(s)) }
  return STAGES[i]
}

// ── 🔥 interest ─────────────────────────────────────────────────────────────

const WEIGHT: Record<EventKind, number> = {
  FORM: 20, VISIT: 4, CALL: 6, WHATSAPP: 4, REPLY: 12,
  GIFT_START: 15, GIFT_LESSON: 5, GIFT_DONE: 15, DEMO_DONE: 15, EVENT_CAME: 15, TEST_DONE: 20,
  LEVEL_SET: 10, QUEUED: 30, BOOKED: 30, PAID: 30, FIRST_SESSION: 10, MONTH_DONE: 10, RENEWED: 20,
}
/** Each kind counts this many times at most (ten website visits are not ten forms). */
const CAP: Partial<Record<EventKind, number>> = { VISIT: 5, GIFT_LESSON: 6, CALL: 3, WHATSAPP: 3 }
/** An action is worth half after this many days. */
export const HALF_LIFE_DAYS = 7

export type Heat = 'HOT' | 'WARM' | 'COLD'
export const HEAT_TEXT: Record<Heat, [string, string, string]> = { HOT: ['Hot', 'سخن', '🔥'], WARM: ['Warm', 'دافي', '🌤️'], COLD: ['Cold', 'بارد', '❄️'] }

export function interest(events: JourneyEvent[], now: Date): { score: number; heat: Heat } {
  const used: Partial<Record<EventKind, number>> = {}
  let sum = 0
  // newest first, so the caps keep the most recent actions
  for (const e of [...events].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    const n = (used[e.kind] ?? 0) + 1
    used[e.kind] = n
    if (CAP[e.kind] && n > CAP[e.kind]!) continue
    const days = Math.max(0, (now.getTime() - e.at.getTime()) / 86_400_000)
    sum += WEIGHT[e.kind] * Math.pow(0.5, days / HALF_LIFE_DAYS)
  }
  const score = Math.min(100, Math.round(sum))
  return { score, heat: score >= 60 ? 'HOT' : score >= 30 ? 'WARM' : 'COLD' }
}

// ── working hours and the first-contact deadline ────────────────────────────

/** days 0 = Sunday … 6 = Saturday; hours in Cairo time. Default: Saturday–Thursday 10:00–20:00, Friday off. */
export type WorkHours = { days: number[]; from: number; to: number }
export const DEFAULT_HOURS: WorkHours = { days: [6, 0, 1, 2, 3, 4], from: 10, to: 20 }

/** `start` + N working hours (only the time inside working hours counts). */
export function addWorkingHours(start: Date, hours: number, wh: WorkHours = DEFAULT_HOURS): Date {
  let left = hours * 60
  // walk in Cairo local time, minute by minute in blocks
  let t = new Date(start.getTime() + cairoOffsetHours(start) * 3_600_000)
  for (let guard = 0; guard < 24 * 60 && left > 0; guard++) {
    const day = t.getUTCDay(), h = t.getUTCHours() + t.getUTCMinutes() / 60
    if (!wh.days.includes(day) || h >= wh.to) { // jump to the next day's opening
      t = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1, wh.from))
      continue
    }
    if (h < wh.from) { t = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), wh.from)); continue }
    const free = (wh.to - h) * 60
    const take = Math.min(free, left)
    t = new Date(t.getTime() + take * 60_000)
    left -= take
  }
  const back = new Date(t.getTime() - 2 * 3_600_000) // local wall time → UTC with the offset of that moment
  return new Date(t.getTime() - cairoOffsetHours(back) * 3_600_000)
}

// ── «the next step» ─────────────────────────────────────────────────────────

export type LeadState = {
  stage: Stage
  heat: Heat
  createdAt: Date
  /** the first call / WhatsApp by staff, if any */
  firstContactAt: Date | null
  lastContactAt: Date | null
  /** «not now» until this day */
  notNowUntil: Date | null
  lost: boolean
  giftDone: boolean
  testDone: boolean
  /** a booking holding a seat until this time, unpaid */
  holdUntil: Date | null
}

export type NextStep = { key: 'CALL_NEW' | 'LATE_FIRST' | 'SEND_CODE' | 'OFFER_TRIAL' | 'SUGGEST_GROUP' | 'REMIND_PAY' | 'KEEP_WARM' | 'FOLLOW_UP' | 'WELCOME' | 'CHECK_IN' | 'NONE'; en: string; ar: string; urgent: boolean; dueAt: Date | null }

export function nextStep(l: LeadState, now: Date, wh: WorkHours = DEFAULT_HOURS, firstContactHours = 2): NextStep {
  const n = (key: NextStep['key'], en: string, ar: string, urgent = false, dueAt: Date | null = null): NextStep => ({ key, en, ar, urgent, dueAt })
  if (l.lost) return n('NONE', 'Not interested', 'مش مهتمين')
  if (l.notNowUntil && now < l.notNowUntil) return n('NONE', 'Not now — waiting for the agreed day', 'مش دلوقتي — مستنيين المعاد المتفق عليه', false, l.notNowUntil)
  if (l.notNowUntil && now >= l.notNowUntil) return n('FOLLOW_UP', 'The agreed day came — call again', 'جه المعاد المتفق عليه — كلّمهم تاني', true)
  if (!l.firstContactAt && ['KNOWN', 'TRIED', 'CHOSEN', 'WAITING'].includes(l.stage)) {
    const due = addWorkingHours(l.createdAt, firstContactHours, wh)
    return now > due ? n('LATE_FIRST', 'Nobody called yet — late', 'ماحدش كلّمهم لسه — متأخر', true, due) : n('CALL_NEW', 'New — call them', 'جديد — كلّمهم', true, due)
  }
  if (l.stage === 'BOOKED' && l.holdUntil) {
    const soon = l.holdUntil.getTime() - now.getTime() < 24 * 3_600_000
    return n('REMIND_PAY', soon ? 'The seat hold ends soon — remind them to pay' : 'Booked — waiting for the payment', soon ? 'الحجز بيخلص قريب — فكّرهم بالدفع' : 'حجزوا — مستنيين الدفع', soon, l.holdUntil)
  }
  if (l.stage === 'TRIED' && l.giftDone) return n('SEND_CODE', 'Finished the gift course — send the discount code', 'خلّصوا الكورس الهدية — ابعتلهم كود الخصم', l.heat === 'HOT')
  if (l.stage === 'KNOWN' || (l.stage === 'TRIED' && !l.testDone)) return n('OFFER_TRIAL', 'Offer the gift course / demo lesson / placement test', 'اعرض عليهم الكورس الهدية أو الدرس التجريبي أو اختبار المستوى', l.heat === 'HOT')
  if (l.stage === 'CHOSEN') return n('SUGGEST_GROUP', 'Level set — suggest a group with free seats', 'المستوى اتحدد — اقترح جروب فيه مكان', l.heat !== 'COLD')
  if (l.stage === 'WAITING') return n('KEEP_WARM', 'Waiting for a seat — see their place in the waiting list', 'مستنيين مكان — شوف دورهم في قايمة الانتظار')
  if (l.stage === 'JOINED') return n('WELCOME', 'Joined — a welcome call in the first week', 'دخلوا الجروب — مكالمة ترحيب أول أسبوع')
  if (l.stage === 'FIRST_MONTH') return n('CHECK_IN', 'First month done — ask how it is going', 'عدّى أول شهر — اسألهم الأمور عاملة إيه')
  return n('NONE', 'Nothing needed now', 'مفيش حاجة مطلوبة دلوقتي')
}

/** «Your work today» order: urgent first, then the hottest, then the oldest. */
export function workOrder<T extends { step: NextStep; score: number; createdAt: Date }>(rows: T[]): T[] {
  return [...rows].filter((r) => r.step.key !== 'NONE').sort((a, b) => Number(b.step.urgent) - Number(a.step.urgent) || b.score - a.score || a.createdAt.getTime() - b.createdAt.getTime())
}

/** Where a customer came from, in plain words (the file showed «REGISTER» and «TEST:track-x», final test 14/12). Unknown = as it is. */
const SOURCE_NAMES: Record<string, [en: string, ar: string]> = {
  SIGNUP: ['Family account on the website', 'حساب العيلة من الموقع'], REGISTER: ['Registration page', 'صفحة التسجيل'], CALLBACK: ['«Call me» on the website', '«كلّموني» من الموقع'],
  BRANCH_DESK: ['Registered at the branch', 'تسجيل في الفرع'], PARTNER: ['Through a partner', 'عن طريق شريك'], STAFF: ['Added by the team', 'ضافه موظف'],
  WEBSITE: ['Website request', 'طلب من الموقع'], FAMILY_ACCOUNT: ['Family account', 'حساب العيلة'], WINBACK: ['Win-back', 'رجوع طالب قديم'], TEST: ['Track / level test', 'اختبار المسار أو المستوى'],
  EVENT_GUEST: ["Event guest's passport", 'باسبور ضيف فعالية'], GP: ['Invited by a friend (event)', 'عزومة صاحب (فعالية)'],
  FORM: ['A form', 'فورم'], AD: ['An ad link', 'رابط إعلان'], PUZZLE: ['A shared puzzle', 'لغز اتشارك'], FAMILY: ['Family account', 'حساب العيلة'],
}
export function sourceName(source: string | null | undefined, ar: boolean): string {
  if (!source) return '—'
  const [head] = source.split(':')
  const known = SOURCE_NAMES[head.toUpperCase()]
  if (known) return known[ar ? 1 : 0]
  const site = SOURCE_LABEL[source.toUpperCase() as VisitSource]
  return site ? (ar ? site.ar : site.en) : source
}
