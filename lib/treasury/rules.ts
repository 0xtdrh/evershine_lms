/**
 * FIN-1 money accounts (2026-10-17) — pure rules, no Prisma.
 * Every payment / top-up / refund / withdrawal / expense / salary / partner payment becomes a movement on an account.
 * The account is chosen from the payment method + branch (Settings → Payments): a branch route wins over an
 * "every branch" route; no route = the movement is "not placed" until one is set.
 */

import { cairoDateTimeToUtc } from '@/lib/dates/cairo'

export const ACCOUNT_KINDS = ['CASH', 'BANK', 'INSTAPAY', 'EWALLET', 'GATEWAY', 'OTHER'] as const
export type AccountKind = (typeof ACCOUNT_KINDS)[number]
export const ACCOUNT_KIND_LABEL: Record<AccountKind | 'PARTNER', [string, string]> = {
  // S820: made automatically per partner, never chosen by hand (so it is not in ACCOUNT_KINDS)
  PARTNER: ['Held by a partner', 'عند شريك'],
  CASH: ['Cash box', 'خزنة كاش'], BANK: ['Bank account', 'حساب بنك'], INSTAPAY: ['InstaPay', 'InstaPay'],
  EWALLET: ['Mobile wallet', 'محفظة موبايل'], GATEWAY: ['Online gateway', 'دفع أونلاين'], OTHER: ['Other', 'أخرى'],
}

export const MOVEMENT_KINDS = ['PAYMENT', 'TOPUP', 'REFUND', 'WITHDRAWAL', 'EXPENSE', 'SALARY', 'PARTNER', 'EVENT', 'TRANSFER', 'ADJUST'] as const
export type MovementKind = (typeof MOVEMENT_KINDS)[number]
export const MOVEMENT_KIND_LABEL: Record<MovementKind, [string, string]> = {
  PAYMENT: ['Invoice payment', 'دفع فاتورة'], TOPUP: ['Wallet top-up', 'شحن محفظة'], REFUND: ['Refund (cash)', 'استرداد كاش'],
  WITHDRAWAL: ['Wallet withdrawal', 'سحب من المحفظة'], EXPENSE: ['Expense', 'مصروف'], SALARY: ['Salary', 'مرتب'],
  PARTNER: ['Partner payment', 'دفعة شريك'], EVENT: ['Private event', 'فعالية خاصة'], TRANSFER: ['Transfer', 'تحويل'], ADJUST: ['Count difference', 'فرق جرد'],
}

export interface Route { method: string; campusId: string | null; accountId: string }

const norm = (s: string) => s.trim().toLowerCase()

/** The account for a payment method in a branch: the branch's own route first, then the "every branch" one. */
export function pickAccount(routes: Route[], method: string | null | undefined, campusId: string | null | undefined): string | null {
  if (!method) return null
  const m = norm(method)
  const same = routes.filter((r) => norm(r.method) === m)
  return (campusId ? same.find((r) => r.campusId === campusId) : undefined)?.accountId ?? same.find((r) => !r.campusId)?.accountId ?? null
}

/** An account opens at the start of its opening date in Cairo (the date is stored at 00:00 UTC, 2 hours later). */
export const openingStart = (d: Date | string) => cairoDateTimeToUtc(new Date(d).toISOString().slice(0, 10), '00:00')

export interface MovementLite { direction: 'IN' | 'OUT' | string; amount: number; date: Date | string }

/** Balance = opening balance + money in − money out, counting movements from the opening date on. */
export function balanceOf(opening: number, openingDate: Date | string, movements: MovementLite[], until?: Date): number {
  const from = openingStart(openingDate).getTime()
  const to = until ? until.getTime() : Infinity
  let b = opening
  for (const m of movements) {
    const t = new Date(m.date).getTime()
    if (t < from || t > to) continue
    b += m.direction === 'IN' ? m.amount : -m.amount
  }
  return Math.round(b * 100) / 100
}

/** End-of-day count: difference = counted − expected; small differences inside the tolerance are approved at once. */
export function countOutcome(expected: number, counted: number, tolerance: number) {
  const difference = Math.round((counted - expected) * 100) / 100
  return { difference, autoApprove: Math.abs(difference) <= Math.max(0, tolerance) }
}

export interface TreasurySettings {
  /** cash boxes should be counted every day (a task appears after this hour, Cairo time) */
  dailyCloseRequired: boolean
  closeAfterHour: number
  /** differences up to this amount are approved automatically */
  tolerance: number
  /** transfers need a second person's approval */
  transferNeedsApproval: boolean
  /** a branch person may send money from their branch account to a company account (e.g. deposit cash in the bank);
   *  such a transfer always waits for someone who sees every place (2026-10-24, owner) */
  branchToCompany: boolean
  /** owner 7/12: an expense of this amount or more waits for a second person (expenses:approve); Super Admin's own never waits */
  expenseApprovalOn: boolean
  expenseApprovalFrom: number
  /** owner 8/12: one person's expenses in the last 7 days (this one included) from this total also wait — a big expense can
   *  not be split into small ones. 0 = no weekly limit */
  expenseWeeklyFrom: number
  /** S2615 (owner 25/12): a cash refund above this amount is approved by someone other than the one who asked for it. 0 = every one */
  cashRefundFrom: number
}
export const DEFAULT_TREASURY_SETTINGS: TreasurySettings = { dailyCloseRequired: true, closeAfterHour: 18, tolerance: 0, transferNeedsApproval: true, branchToCompany: true, expenseApprovalOn: true, expenseApprovalFrom: 1000, expenseWeeklyFrom: 3000, cashRefundFrom: 1000 }

/** S2614 (owner 25/12): changing these on an approved expense sends it back for approval (the receipt and the notes do not). */
export const EXPENSE_CHECKED = ['title', 'description', 'amount', 'category', 'categoryId', 'date', 'campusId', 'paymentSource', 'paymentReference'] as const
/** Expense.beforeEdit: the approved values, and who edited. */
export type ExpenseBefore = Partial<Record<(typeof EXPENSE_CHECKED)[number], string | number | null>> & { byId: string }
const plain = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v === undefined || v === null || v === '' ? null : typeof v === 'object' ? Number(v) : v)
/** What an edit really changes (the form sends every field, also the ones nobody touched). */
export function expenseChanges(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return Object.keys(after).filter((k) => after[k] !== undefined && (k === 'amount' ? Math.abs(Number(before[k]) - Number(after[k])) >= 0.005 : plain(before[k]) !== plain(after[k])))
}

/** S2615: does this refund need a second person? (the wallet keeps the money with us, so only cash) */
export const refundNeedsTwo = (r: { method: string; amount: number }, s: Pick<TreasurySettings, 'cashRefundFrom'>) => r.method === 'CASH' && r.amount > Math.max(0, Number(s.cashRefundFrom) || 0) + 0.001

/** Does a new (or raised) expense wait for a second person's approval? `weekBefore` = the same person's other expenses
 *  recorded in the last 7 days (not removed). */
export function expenseNeedsApproval(amount: number, role: string, s: Pick<TreasurySettings, 'expenseApprovalOn' | 'expenseApprovalFrom'> & { expenseWeeklyFrom?: number }, weekBefore = 0): boolean {
  return expenseWaitKind(amount, role, s, weekBefore) !== null
}

/** Why it waits: SINGLE = this expense reaches the one-expense limit; WEEKLY = the person's last 7 days reach the weekly limit. */
export function expenseWaitKind(amount: number, role: string, s: Pick<TreasurySettings, 'expenseApprovalOn' | 'expenseApprovalFrom'> & { expenseWeeklyFrom?: number }, weekBefore = 0): 'SINGLE' | 'WEEKLY' | null {
  if (!s.expenseApprovalOn || role === 'SUPER_ADMIN') return null
  const from = Number(s.expenseApprovalFrom)
  if (Number.isFinite(from) && from >= 0 && Number(amount) >= from) return 'SINGLE'
  const week = Number(s.expenseWeeklyFrom ?? 0)
  return Number.isFinite(week) && week > 0 && Number(weekBefore) + Number(amount) >= week ? 'WEEKLY' : null
}

/** Who may approve / reject a waiting expense: never the person who recorded it, except Super Admin. */
export function expenseDecisionRefusal(e: { isApproved: boolean; isDeleted: boolean; recordedByUserId: string | null; editedById?: string | null }, user: { id: string; role: string }): string | null {
  if (e.isDeleted) return 'This expense was removed · المصروف ده اتشال'
  if (e.isApproved) return 'Already approved · اتوافق عليه قبل كده'
  if (e.recordedByUserId === user.id && user.role !== 'SUPER_ADMIN') return 'Another person must approve an expense you recorded · لازم شخص تاني يوافق على مصروف انت اللي سجّلته'
  if (e.editedById === user.id && user.role !== 'SUPER_ADMIN') return 'Another person must approve an expense you edited · لازم شخص تاني يوافق على مصروف انت اللي عدّلته'
  return null
}

/** Built-in expense categories (the old fixed list) — the owner can rename, hide or add more. */
export const DEFAULT_EXPENSE_CATEGORIES: { key: string; nameEn: string; nameAr: string }[] = [
  { key: 'UTILITIES', nameEn: 'Utilities (electricity, water, internet)', nameAr: 'مرافق (كهربا، مية، نت)' },
  { key: 'SALARIES', nameEn: 'Salaries (non-teaching staff)', nameAr: 'مرتبات (غير المدربين)' },
  { key: 'MAINTENANCE', nameEn: 'Maintenance', nameAr: 'صيانة' },
  { key: 'STATIONERY', nameEn: 'Stationery & supplies', nameAr: 'أدوات مكتبية ومستلزمات' },
  { key: 'EQUIPMENT', nameEn: 'Equipment & kits', nameAr: 'أجهزة وكيتات' },
  { key: 'TRANSPORT', nameEn: 'Transport', nameAr: 'مواصلات' },
  { key: 'EVENTS', nameEn: 'Events', nameAr: 'فعاليات' },
  { key: 'MISCELLANEOUS', nameEn: 'Other', nameAr: 'أخرى' },
]
export const ENUM_CATEGORIES = DEFAULT_EXPENSE_CATEGORIES.map((c) => c.key)
