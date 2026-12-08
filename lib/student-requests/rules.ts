/**
 * Phase 2 (owner 28/11): freeze / stop / change requests — pure rules (tests/student-requests.test.ts).
 * Owner decisions: FREEZE keeps the place in the curriculum + priority and has limits (days, times a year); STOP leaves but the
 * return point is still kept; settings may forbid mid-month stops and any refund of money already paid; the family picks the
 * return group from suggestions and staff confirm; a student 18+ (setting) or with no parent acts for himself.
 */

import { z } from 'zod'
import { realDay } from '@/lib/validation/day'

export const KINDS = ['FREEZE', 'STOP', 'CHANGE'] as const
export const REASONS = ['PRICE', 'TIME', 'LEVEL', 'TRAVEL', 'SCHOOL', 'HEALTH', 'MOVED', 'OTHER'] as const
export const MODES = ['BRANCH', 'ONLINE', 'ONE_TO_ONE', 'RECORDED'] as const
export type Kind = (typeof KINDS)[number]
export type Reason = (typeof REASONS)[number]

export const REASON_LABEL: Record<Reason, { en: string; ar: string }> = {
  PRICE: { en: 'The price', ar: 'السعر' },
  TIME: { en: 'The time does not suit', ar: 'المعاد مش مناسب' },
  LEVEL: { en: 'The level', ar: 'المستوى' },
  TRAVEL: { en: 'Travelling', ar: 'سفر' },
  SCHOOL: { en: 'School exams / pressure', ar: 'امتحانات أو ضغط المدرسة' },
  HEALTH: { en: 'Health', ar: 'ظروف صحية' },
  MOVED: { en: 'Moved away', ar: 'نقلنا من المكان' },
  OTHER: { en: 'Something else', ar: 'حاجة تانية' },
}
export const KIND_LABEL: Record<Kind, { en: string; ar: string }> = {
  FREEZE: { en: 'Freeze (coming back)', ar: 'تجميد (هيرجع)' },
  STOP: { en: 'Stop', ar: 'إيقاف' },
  CHANGE: { en: 'Change the time / way', ar: 'تغيير المعاد أو الطريقة' },
}

export interface RequestSettings {
  /** may a freeze / stop start in the middle of the paid month (else: at its end) */
  allowMidCycle: boolean
  /** may money already paid come back (as wallet credit) when it starts mid-month */
  allowRefund: boolean
  freezeMaxDays: number
  freezePerYear: number
  /** a student this age or older (or with no parent) sends his own requests */
  adultAge: number
  /** reminder before the expected return; a freeze that runs out becomes a stop after these days */
  reminderDays: number
  graceDays: number
}
export const REQUEST_DEFAULTS: RequestSettings = { allowMidCycle: false, allowRefund: false, freezeMaxDays: 60, freezePerYear: 2, adultAge: 18, reminderDays: 3, graceDays: 7 }

export const settingsSchema = z.object({
  allowMidCycle: z.boolean(), allowRefund: z.boolean(),
  freezeMaxDays: z.number().int().min(7).max(365), freezePerYear: z.number().int().min(0).max(12),
  adultAge: z.number().int().min(12).max(30), reminderDays: z.number().int().min(0).max(30), graceDays: z.number().int().min(0).max(60),
})

export const requestSchema = z.object({
  studentId: z.string().min(1),
  classSectionId: z.string().min(1).nullable().optional(),
  kind: z.enum(KINDS),
  reason: z.enum(REASONS),
  note: z.string().trim().max(1000).optional().nullable(),
  timing: z.enum(['CYCLE_END', 'NOW']).default('CYCLE_END'),
  returnDate: realDay().optional().nullable(),
  wantedMode: z.enum(MODES).optional().nullable(),
  targetGroupId: z.string().min(1).optional().nullable(),
})

/** Who sends requests for this student: the parent, or the student himself when he is an adult / has no parent. */
export function independentStudent(s: { age: number | null; hasParent: boolean }, adultAge: number): boolean {
  if (!s.hasParent) return true
  return s.age != null && s.age >= adultAge
}

const DAY = 86_400_000
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)

/**
 * What a new request needs before it may be sent / confirmed. `exception` = allowed only with student_requests:approve
 * (a manager); `error` = never.
 */
export function checkRequest(r: { kind: Kind; timing: 'CYCLE_END' | 'NOW'; returnDate: string | null; targetGroupId: string | null; wantedMode: string | null },
  ctx: { today: string; freezesThisYear: number; open: boolean }, set: RequestSettings): { error?: string; exceptions: string[] } {
  const exceptions: string[] = []
  if (ctx.open) return { error: 'There is already an open request for this student · فيه طلب مفتوح للطالب ده', exceptions }
  if (r.kind === 'CHANGE' && !r.targetGroupId && !r.wantedMode) return { error: 'Choose the new group or the way · اختار الجروب الجديد أو الطريقة', exceptions }
  if (r.kind === 'FREEZE') {
    if (!r.returnDate) return { error: 'Write the expected return day · اكتب يوم الرجوع المتوقع', exceptions }
    const d = days(ctx.today, r.returnDate)
    if (d <= 0) return { error: 'The return day must be after today · يوم الرجوع لازم يكون بعد النهارده', exceptions }
    if (d > set.freezeMaxDays) exceptions.push('FREEZE_TOO_LONG')
    if (ctx.freezesThisYear >= set.freezePerYear) exceptions.push('FREEZE_TOO_MANY')
  }
  if (r.kind !== 'CHANGE' && r.timing === 'NOW' && !set.allowMidCycle) exceptions.push('MID_CYCLE')
  return { exceptions }
}

export const EXCEPTION_LABEL: Record<string, { en: string; ar: string }> = {
  FREEZE_TOO_LONG: { en: 'Longer than the freeze limit', ar: 'أطول من مدة التجميد المسموحة' },
  FREEZE_TOO_MANY: { en: 'More freezes this year than allowed', ar: 'تجميد أكتر من العدد المسموح في السنة' },
  MID_CYCLE: { en: 'Starts in the middle of the paid month', ar: 'بيبدأ في نص الشهر المدفوع' },
  REFUND: { en: 'Money comes back to the wallet', ar: 'فلوس هترجع للمحفظة' },
}

/** The student's place in the level: session N of the level (months before × sessions a month + held this month). */
export const levelPosition = (cycleNumber: number, perCycle: number, heldThisCycle: number) => Math.max(0, (Math.max(1, cycleNumber) - 1) * perCycle + heldThisCycle)

export type Fit = 'SAME_POINT' | 'AHEAD' | 'BEHIND'
/**
 * Groups of the same level sorted by how close they are to the student's point. AHEAD = the group passed his point (he
 * catches up with the lessons he missed, allowed up to `maxAhead` sessions); BEHIND = he repeats a few sessions.
 */
export function rankGroups<T extends { position: number }>(groups: T[], studentPos: number, maxAhead = 2): (T & { gap: number; fit: Fit; ok: boolean })[] {
  return groups
    .map((g) => { const gap = g.position - studentPos; return { ...g, gap, fit: (gap === 0 ? 'SAME_POINT' : gap > 0 ? 'AHEAD' : 'BEHIND') as Fit, ok: gap <= maxAhead } })
    .sort((a, b) => Number(b.ok) - Number(a.ok) || Math.abs(a.gap) - Math.abs(b.gap))
}

/** Freeze timeline: remind N days before the return day; after the grace days it becomes a stop. */
export function freezeState(f: { returnDate: string; returnedAt: Date | null; expiredAt: Date | null; remindedAt: Date | null }, today: string, set: RequestSettings): 'BACK' | 'EXPIRED' | 'REMIND' | 'EXPIRE_NOW' | 'FROZEN' {
  if (f.returnedAt) return 'BACK'
  if (f.expiredAt) return 'EXPIRED'
  const d = days(today, f.returnDate)
  if (d < -set.graceDays) return 'EXPIRE_NOW'
  if (d <= set.reminderDays && !f.remindedAt) return 'REMIND'
  return 'FROZEN'
}

/** Report: shares of the active students that are frozen / stopped, and how many of them came back. */
export function requestStats(i: { active: number; frozen: number; stopped: number; returned: number; leftInPeriod: number }) {
  const base = i.active + i.frozen
  const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 1000) / 10 : 0)
  return { frozenPct: pct(i.frozen, base), stoppedPct: pct(i.stopped, base + i.stopped), returnPct: pct(i.returned, i.leftInPeriod) }
}
