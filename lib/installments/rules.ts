/**
 * Batch B (owner 5/12) — instalments with a schedule, pure rules. Tests: tests/installments.test.ts.
 *  - Only for groups that allow instalments (ClassSection.installmentsAllowed).
 *  - A plan = 2–6 parts, each a % of the invoice and WHEN it is due: at the start of the cycle, the middle, or N days
 *    after the start. The owner sets the company plan; a level or a group may have its own (the most specific wins).
 *  - Payments are NOT split by hand: the money paid on the invoice covers the parts in order (part 1 first).
 *  - A late part = a reminder only (owner 5/12: the lessons are never locked for it) + «your work today» for the office.
 *  - The invoice's due date follows the next unpaid part, so every «late invoices» list keeps one meaning.
 */
import { isRealDay } from '@/lib/validation/day'
import { z } from 'zod'

export const partSchema = z.object({
  percent: z.number().min(1).max(100),
  when: z.enum(['START', 'MID', 'DAYS']),
  days: z.number().int().min(0).max(365).optional(),
})
export const planSchema = z.object({ parts: z.array(partSchema).min(2).max(6) })
  .refine((p) => Math.abs(p.parts.reduce((a, x) => a + x.percent, 0) - 100) < 0.01, { message: 'The parts must add up to 100% · لازم الأقساط مجموعها 100%' })
export type Plan = z.infer<typeof planSchema>

export const plansSettingsSchema = z.object({
  /** the company plan (default: 2 parts, 50% at the start + 50% in the middle of the cycle) */
  company: planSchema.default({ parts: [{ percent: 50, when: 'START' }, { percent: 50, when: 'MID' }] }),
  levels: z.record(z.string(), planSchema).default({}),
  groups: z.record(z.string(), planSchema).default({}),
  /** days before a part's date to remind the family */
  remindDaysBefore: z.number().int().min(0).max(14).default(3),
})
export type PlansSettings = z.infer<typeof plansSettingsSchema>
export const DEFAULT_PLANS: PlansSettings = plansSettingsSchema.parse({})

/** group > level > company */
export function planFor(s: PlansSettings, ctx: { groupId?: string | null; levelId?: string | null }): { plan: Plan; from: 'GROUP' | 'LEVEL' | 'COMPANY' } {
  if (ctx.groupId && s.groups[ctx.groupId]) return { plan: s.groups[ctx.groupId], from: 'GROUP' }
  if (ctx.levelId && s.levels[ctx.levelId]) return { plan: s.levels[ctx.levelId], from: 'LEVEL' }
  return { plan: s.company, from: 'COMPANY' }
}

const DAY = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const at = (s: string) => new Date(`${s}T00:00:00Z`)
const r2 = (n: number) => Math.round(n * 100) / 100

export interface SchedulePart { n: number; amount: number; dueDate: string }

/**
 * The parts of one invoice. `start` = the cycle's first day (or the invoice due date when the cycle has not started),
 * `end` = the cycle's expected end (else start + 28 days). Amounts in piastres-safe rounding; the last part takes the rest.
 * A part is never due before the first one.
 */
export function buildSchedule(total: number, plan: Plan, start: string, end?: string | null): SchedulePart[] {
  const s = at(start)
  const e = end && at(end) > s ? at(end) : new Date(s.getTime() + 28 * DAY)
  const mid = new Date(s.getTime() + Math.round((e.getTime() - s.getTime()) / 2 / DAY) * DAY)
  let left = r2(total)
  return plan.parts.map((p, i) => {
    const last = i === plan.parts.length - 1
    const amount = last ? left : r2((total * p.percent) / 100)
    left = r2(left - amount)
    const due = p.when === 'START' ? s : p.when === 'MID' ? mid : new Date(s.getTime() + (p.days ?? 0) * DAY)
    return { n: i + 1, amount, dueDate: ymd(due < s ? s : due) }
  })
}

export type PartState = 'PAID' | 'PARTIAL' | 'LATE' | 'DUE_SOON' | 'UPCOMING' | 'CUT'
export interface PartStatus extends SchedulePart { paid: number; left: number; state: PartState }

/**
 * What is paid of each part (the paid money covers the parts in order) and which ones are late.
 * test 16/12: `total` = the invoice total NOW. When it was cut after the schedule was made (a transfer, a cancelled rest),
 * the parts beyond it are CUT: never owed, never late, never reminded.
 */
export function scheduleStatus(parts: SchedulePart[], paidAmount: number, today: string, soonDays = 3, total?: number): { parts: PartStatus[]; next: PartStatus | null; lateAmount: number; latePart: PartStatus | null } {
  let money = r2(paidAmount)
  let room = total == null ? Infinity : r2(total)
  const soon = ymd(new Date(at(today).getTime() + soonDays * DAY))
  const out = [...parts].sort((a, b) => a.n - b.n).map((p0): PartStatus => {
    const amount = r2(Math.min(p0.amount, Math.max(0, room)))
    room = room === Infinity ? room : r2(room - amount)
    if (amount <= 0.009) return { ...p0, paid: 0, left: 0, state: 'CUT' }
    const p = { ...p0, amount }
    const paid = r2(Math.min(p.amount, Math.max(0, money)))
    money = r2(money - paid)
    const left = r2(p.amount - paid)
    const state: PartState = left <= 0.009 ? 'PAID' : p.dueDate < today ? 'LATE' : p.dueDate <= soon ? (paid > 0 ? 'PARTIAL' : 'DUE_SOON') : paid > 0 ? 'PARTIAL' : 'UPCOMING'
    return { ...p, paid, left, state }
  })
  const late = out.filter((p) => p.state === 'LATE')
  return { parts: out, next: out.find((p) => p.left > 0.009) ?? null, lateAmount: r2(late.reduce((a, p) => a + p.left, 0)), latePart: late[0] ?? null }
}

/** The invoice's due date = the next unpaid part (null = all paid: keep the date it has). */
export const invoiceDueDate = (parts: SchedulePart[], paidAmount: number, today: string) => scheduleStatus(parts, paidAmount, today).next?.dueDate ?? null

/** A schedule edited by hand must still add up to the invoice total and keep its dates in order. */
export function checkEdited(parts: SchedulePart[], total: number): string | null {
  if (parts.length < 1 || parts.length > 6) return 'Between 1 and 6 parts · من قسط لـ 6 أقساط'
  if (parts.some((p) => !(p.amount > 0) || !isRealDay(p.dueDate))) return 'Each part needs an amount and a date · كل قسط محتاج مبلغ وتاريخ'
  if (Math.abs(r2(parts.reduce((a, p) => a + p.amount, 0)) - r2(total)) > 0.01) return 'The parts must add up to the invoice total · لازم مجموع الأقساط يساوي إجمالي الفاتورة'
  for (let i = 1; i < parts.length; i++) if (parts[i].dueDate < parts[i - 1].dueDate) return 'The dates must be in order · التواريخ لازم تكون بالترتيب'
  return null
}

/** Parts to remind about today: due within N days (or today), not paid, not reminded yet. */
export function partsToRemind(st: PartStatus[], reminded: Set<number>, today: string, daysBefore: number): PartStatus[] {
  const until = ymd(new Date(at(today).getTime() + daysBefore * DAY))
  return st.filter((p) => p.left > 0.009 && p.dueDate >= today && p.dueDate <= until && !reminded.has(p.n))
}
