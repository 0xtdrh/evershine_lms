/**
 * S2683: one table — how much each role or job title may approve alone; above it the direct manager decides. Pure.
 * The older rules stay where they are (two people for a big cash refund, a typed discount above the company's %): this
 * table only says WHO may say yes to how much. No limit written = as before.
 */
import { z } from 'zod'
import { isRealDay } from '@/lib/validation/day'

export const LIMIT_KINDS = ['DISCOUNT', 'REFUND', 'EXPENSE', 'VOID', 'TRANSFER', 'BOX', 'PAYROLL'] as const
export type LimitKind = (typeof LIMIT_KINDS)[number]
/** What each decision is called, its unit, and the permission that lets somebody take it. */
export const KIND_INFO: Record<LimitKind, { en: string; ar: string; unit: '%' | 'EGP'; perm: [string, string] | null }> = {
  DISCOUNT: { en: 'Discount', ar: 'خصم', unit: '%', perm: null },
  REFUND: { en: 'Refund or wallet withdrawal', ar: 'استرداد أو سحب من المحفظة', unit: 'EGP', perm: ['refunds', 'approve'] },
  EXPENSE: { en: 'Expense', ar: 'مصروف', unit: 'EGP', perm: ['expenses', 'approve'] },
  VOID: { en: 'Cancelling a receipt', ar: 'إلغاء إيصال', unit: 'EGP', perm: ['payment_voids', 'approve'] },
  TRANSFER: { en: 'Moving money between accounts', ar: 'تحويل بين الحسابات', unit: 'EGP', perm: ['treasury', 'approve'] },
  BOX: { en: 'Cash box difference', ar: 'فرق في الخزنة', unit: 'EGP', perm: ['treasury', 'approve'] },
  PAYROLL: { en: 'Paying salaries (one press)', ar: 'صرف مرتبات (الضغطة الواحدة)', unit: 'EGP', perm: ['salaries', 'approve'] },
}
const amount = z.number().min(0).max(10_000_000).nullable()
/** key = a role («ADMIN») or «T:<job title id>»; the title wins. */
export const limitsSchema = z.record(z.string().regex(/^([A-Z_]{4,20}|T:[\w-]{5,40})$/), z.object({ DISCOUNT: amount.optional(), REFUND: amount.optional(), EXPENSE: amount.optional(), VOID: amount.optional(), TRANSFER: amount.optional(), BOX: amount.optional(), PAYROLL: amount.optional() }).strict())
  .refine((v) => Object.keys(v).length <= 60, 'Too many rows · صفوف كتير')
export type LimitTable = z.infer<typeof limitsSchema>

/** null = no limit. The owner (Super Admin) never has one. */
export function limitFor(table: LimitTable, who: { role: string; titleId?: string | null }, kind: LimitKind): number | null {
  if (who.role === 'SUPER_ADMIN') return null
  return (who.titleId ? table[`T:${who.titleId}`]?.[kind] : undefined) ?? table[who.role]?.[kind] ?? null
}
export const within = (limit: number | null, value: number) => limit === null || value <= limit + 0.004

/** What a stand-in may be given: only decisions, never settings or accounts. */
export const DEPUTY_POWERS = ['refunds:approve', 'expenses:approve', 'payment_voids:approve', 'salaries:approve', 'leaves:approve', 'teacher_absences:approve'] as const
export type DeputyPower = (typeof DEPUTY_POWERS)[number]
export const POWER_LABEL: Record<DeputyPower, { en: string; ar: string; money: boolean }> = {
  'refunds:approve': { en: 'Refunds', ar: 'الاستردادات', money: true }, 'expenses:approve': { en: 'Expenses', ar: 'المصاريف', money: true },
  'payment_voids:approve': { en: 'Cancelling receipts', ar: 'إلغاء الإيصالات', money: true }, 'salaries:approve': { en: 'Paying salaries', ar: 'صرف المرتبات', money: true },
  'leaves:approve': { en: 'Leaves', ar: 'الإجازات', money: false }, 'teacher_absences:approve': { en: 'Instructor absences', ar: 'غياب المدربين', money: false },
}
export const deputySchema = z.object({
  userId: z.string().min(5).max(40), deputyId: z.string().min(5).max(40),
  fromDate: z.string().refine(isRealDay, 'Not a real date · التاريخ ده مش موجود'), toDate: z.string().refine(isRealDay, 'Not a real date · التاريخ ده مش موجود'),
  powers: z.array(z.enum(DEPUTY_POWERS)).max(DEPUTY_POWERS.length).default([]),
  /** the most one decision may be worth (EGP); needed with any money power */
  maxAmount: z.coerce.number().min(1).max(1_000_000).nullish(), note: z.string().trim().max(300).nullish(),
}).superRefine((v, c) => {
  const bad = (path: string, message: string) => c.addIssue({ code: 'custom', path: [path], message })
  if (v.userId === v.deputyId) bad('deputyId', 'Choose another person · اختار حد تاني')
  if (v.toDate < v.fromDate) bad('toDate', 'The end is before the start · النهاية قبل البداية')
  else if (Date.parse(v.toDate) - Date.parse(v.fromDate) > 92 * 86_400_000) bad('toDate', 'Three months at most · 3 شهور بالكتير')
  if (v.powers.some((p) => POWER_LABEL[p].money) && !v.maxAmount) bad('maxAmount', 'Write the most one decision may be worth · اكتب أقصى مبلغ للقرار الواحد')
})
export type DeputyInput = z.infer<typeof deputySchema>

/**
 * May this person take this decision, and in whose name? His own right within his own limit = himself; else what he
 * stands in for, up to that deal's amount = «on behalf of». `amount` null = a decision with no money.
 */
export function decide(v: { own: boolean; ownLimit: number | null; amount: number | null; standsFor: { userId: string; max: number | null }[] }): { ok: true; onBehalfOf: string | null } | { ok: false; why: 'NO_RIGHT' | 'OVER_LIMIT' } {
  if (v.own && within(v.ownLimit, v.amount ?? 0)) return { ok: true, onBehalfOf: null }
  const as = v.standsFor.find((d) => v.amount === null || (d.max !== null && within(d.max, v.amount)))
  if (as) return { ok: true, onBehalfOf: as.userId }
  return { ok: false, why: v.own || v.standsFor.length ? 'OVER_LIMIT' : 'NO_RIGHT' }
}

/** S2730: which jobs stop when one person is away: held by nobody else. `holders` = who can do each job. */
export function onlyOne<T extends { key: string }>(jobs: (T & { holders: string[] })[]): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const j of jobs) { const h = [...new Set(j.holders)]; if (h.length === 1) out.set(h[0], [...(out.get(h[0]) ?? []), j]) }
  return out
}
