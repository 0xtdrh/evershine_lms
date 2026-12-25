/**
 * a02 M4 batch 1 (2026-11-02, owner) — recorded courses: pure rules (tests/recorded.test.ts).
 * A recorded course is a level's curriculum a student takes alone, with no instructor and no schedule. It is stored as a group of one
 * (`ClassSection.kind` RECORDED) so lessons, quizzes, invoices, wallet and refunds are shared; it never shows on the Groups screens.
 * SUBSCRIPTION: open for N days from when it is paid; when it ends the lessons lock and the progress stays. ONE_TIME: never locks.
 * A certificate needs every lesson done and, when the course asks for it, the final exam passed; it goes through the normal
 * certificate hide / reveal (hidden until staff reveal it, or revealed at once by the course's setting).
 */

export const KIND_RECORDED = 'RECORDED'
export const SECTION_RECORDED = '(REC)'
export const ACCESS_PLANS = ['SUBSCRIPTION', 'ONE_TIME'] as const
export type AccessPlan = (typeof ACCESS_PLANS)[number]
export const OPEN_MODES = ['ALL', 'PREVIOUS'] as const
export type OpenMode = (typeof OPEN_MODES)[number]
export type AccessState = 'OPEN' | 'NOT_PAID' | 'EXPIRED'

const DAY = 86_400_000

/** Can the student open the lessons now? `applied` = paid periods already counted. */
export function accessState(i: { plan: string | null; endsAt: Date | null; applied: number }, now: Date): AccessState {
  if (i.applied < 1) return 'NOT_PAID'
  if (i.plan === 'ONE_TIME') return 'OPEN'
  return i.endsAt && i.endsAt > now ? 'OPEN' : 'EXPIRED'
}

/** A newly paid period runs from the payment, or on from the current end when renewed early. */
export function extendAccess(endsAt: Date | null, paidAt: Date, days: number): Date {
  const from = endsAt && endsAt > paidAt ? endsAt : paidAt
  return new Date(from.getTime() + days * DAY)
}

export function lockMessage(state: AccessState): { en: string; ar: string } | null {
  if (state === 'NOT_PAID') return { en: 'Opens when the invoice is paid', ar: 'بيفتح لما الفاتورة تتدفع' }
  if (state === 'EXPIRED') return { en: 'The subscription ended; renew it to continue. Your progress is kept.', ar: 'الاشتراك خلص؛ جدّده علشان تكمل. تقدّمك محفوظ.' }
  return null
}

/**
 * 9-ب: is an open course for this student? (pure, tests/recorded-open.test.ts)
 * Free only; the student is active with us; optional limits by branch, by the tracks the student studies, by age.
 */
export function openFits(
  c: { openToAll: boolean; isActive: boolean; oneTimePrice: number | null; subscriptionPrice: number | null; openCampusIds: string[] | null; openTrackIds: string[] | null; openMinAge: number | null; openMaxAge: number | null; openFrom?: Date | string | null; openUntil?: Date | string | null },
  s: { active: boolean; campusId: string | null; trackIds: string[]; age: number | null },
  now: Date = new Date(),
): boolean {
  if (!c.openToAll || !c.isActive || !s.active) return false
  if (c.openFrom && new Date(c.openFrom) > now) return false
  if (c.openUntil && new Date(c.openUntil).getTime() + 86_400_000 <= now.getTime()) return false // open through the whole last day
  if (!(c.oneTimePrice === 0 && (c.subscriptionPrice == null || c.subscriptionPrice === 0))) return false
  if (c.openCampusIds?.length && (!s.campusId || !c.openCampusIds.includes(s.campusId))) return false
  if (c.openTrackIds?.length && !s.trackIds.some((t) => c.openTrackIds!.includes(t))) return false
  if (c.openMinAge != null && (s.age == null || s.age < c.openMinAge)) return false
  if (c.openMaxAge != null && (s.age == null || s.age > c.openMaxAge)) return false
  return true
}

export function progressPct(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0
}

/** Is the student ready for the certificate? */
export function certificateReady(i: { done: number; total: number; examRequired: boolean; hasExam: boolean; examScore: number | null; passMark: number | null }): boolean {
  if (i.total <= 0 || i.done < i.total) return false
  if (!i.examRequired) return true
  return i.hasExam && i.examScore != null && i.examScore >= (i.passMark ?? 50)
}

/** The price and days this plan needs; a problem message when the course does not offer it. */
export function planOffer(c: { subscriptionPrice: number | null; subscriptionDays: number | null; oneTimePrice: number | null }, plan: AccessPlan): { price: number; days: number | null } | null {
  if (plan === 'ONE_TIME') return c.oneTimePrice == null ? null : { price: c.oneTimePrice, days: null }
  return c.subscriptionPrice == null || !c.subscriptionDays ? null : { price: c.subscriptionPrice, days: c.subscriptionDays }
}

/** Lessons to take off a refund: the ones opened since this invoice; a subscription period that is over counts as all of them. */
export function lessonsUsed(i: { opened: number; total: number; plan: string | null; cycle: number | null; applied: number; endsAt: Date | null }, now: Date): number {
  const over = i.plan === 'SUBSCRIPTION' && ((i.cycle ?? 1) < i.applied || (!!i.endsAt && i.endsAt <= now))
  return over ? i.total : Math.min(i.opened, i.total)
}

/** The period that is open: is its money still with us? No invoice, or nothing to pay = a free course. */
export function moneyStillThere(bills: { total: number; paid: number; refunded: number }[]): boolean {
  const toPay = bills.filter((b) => b.total > 0)
  return !toPay.length || toPay.some((b) => b.paid > 0 && b.refunded < b.paid)
}
