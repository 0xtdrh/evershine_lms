/**
 * FIN-2 extra fees + platform fee (2026-10-17) — pure rules, no Prisma.
 * A fee type has a company default (REQUIRED / OPTIONAL) and may have rules for a partner, place, track, course,
 * level, group or one student, or for every recorded course (S962); the MOST SPECIFIC rule wins (student > group >
 * recorded courses > level > course > track > place > partner > default). EXEMPT = never charged. Frequency decides the period, so a fee is never charged twice:
 * MONTHLY = every new monthly invoice, PER_LEVEL = once per level, YEARLY = once per calendar year,
 * ONCE = once ever (registration), MANUAL = only when staff add it.
 */

import { cairoMonthStart } from '@/lib/dates/cairo'

export const FEE_FREQUENCIES = ['MONTHLY', 'PER_LEVEL', 'YEARLY', 'ONCE', 'MANUAL'] as const
export type FeeFrequency = (typeof FEE_FREQUENCIES)[number]
export const FEE_MODES = ['REQUIRED', 'OPTIONAL', 'EXEMPT'] as const
export type FeeMode = (typeof FEE_MODES)[number]
export const ON_UNPAID = ['REMIND', 'LOCK_LMS', 'BLOCK_NEXT', 'COUNT_WARNING'] as const
export type OnUnpaid = (typeof ON_UNPAID)[number]
export const FEE_SCOPES = ['PARTNER', 'CAMPUS', 'TRACK', 'COURSE', 'LEVEL', 'RECORDED', 'GROUP', 'STUDENT'] as const
export type FeeScope = (typeof FEE_SCOPES)[number]
/** S962: the one target of a RECORDED rule — every recorded course. */
export const RECORDED_ALL = 'ALL'

export const FREQUENCY_LABEL: Record<FeeFrequency, [string, string]> = {
  MONTHLY: ['Every month', 'كل شهر'], PER_LEVEL: ['Once per level', 'مرة لكل مستوى'], YEARLY: ['Once a year', 'مرة في السنة'],
  ONCE: ['Once (on joining)', 'مرة واحدة (عند التسجيل)'], MANUAL: ['Only when staff add it', 'لما الموظف يضيفه بس'],
}
export const MODE_LABEL: Record<FeeMode, [string, string]> = { REQUIRED: ['Required', 'إجباري'], OPTIONAL: ['Optional', 'اختياري'], EXEMPT: ['Not charged', 'معفي'] }
export const ON_UNPAID_LABEL: Record<OnUnpaid, [string, string]> = {
  REMIND: ['Reminder only', 'تذكير بس'],
  LOCK_LMS: ['Lock the learning platform', 'قفل المنصة التعليمية'],
  BLOCK_NEXT: ['Cannot move to the next month / level', 'مايعدّيش للشهر أو المستوى اللي بعده'],
  COUNT_WARNING: ['Counts in the mid-month payment warning', 'تتحسب في تحذير نص الشهر'],
}
export const SCOPE_LABEL: Record<FeeScope, [string, string]> = {
  PARTNER: ['Partner', 'شريك'], CAMPUS: ['Branch / place', 'فرع / مكان'], TRACK: ['Track', 'تراك'], COURSE: ['Course', 'كورس'],
  LEVEL: ['Level', 'مستوى'], RECORDED: ['Recorded courses', 'الكورسات المسجّلة'], GROUP: ['Group', 'جروب'], STUDENT: ['Student', 'طالب'],
}

/** Most specific first. */
const ORDER: FeeScope[] = ['STUDENT', 'GROUP', 'RECORDED', 'LEVEL', 'COURSE', 'TRACK', 'CAMPUS', 'PARTNER']

export interface FeeTypeLite { amount: number; frequency: FeeFrequency; defaultMode: FeeMode | string; onUnpaid: OnUnpaid | string }
export interface FeeRuleLite { scopeType: FeeScope | string; scopeId: string; mode: FeeMode | string; amount: number | null; frequency: string | null; onUnpaid: string | null }
export type FeeContext = Partial<Record<FeeScope, string | null>>

export interface ResolvedFee { mode: FeeMode; amount: number; frequency: FeeFrequency; onUnpaid: OnUnpaid; from: FeeScope | 'DEFAULT' }

export function resolveFee(type: FeeTypeLite, rules: FeeRuleLite[], ctx: FeeContext): ResolvedFee {
  for (const scope of ORDER) {
    const id = ctx[scope]
    if (!id) continue
    const r = rules.find((x) => x.scopeType === scope && x.scopeId === id)
    if (r) {
      return {
        mode: r.mode as FeeMode, amount: r.amount ?? type.amount, frequency: (r.frequency as FeeFrequency) || type.frequency,
        onUnpaid: (r.onUnpaid as OnUnpaid) || (type.onUnpaid as OnUnpaid), from: scope,
      }
    }
  }
  return { mode: type.defaultMode as FeeMode, amount: type.amount, frequency: type.frequency, onUnpaid: type.onUnpaid as OnUnpaid, from: 'DEFAULT' }
}

/** The period a charge belongs to (the unique key that stops charging twice). null = MANUAL (always a new charge). */
export function periodKey(frequency: FeeFrequency, at: { date: Date; levelId?: string | null }): string | null {
  // S1327: the CAIRO month / year (between 00:00 and 02:00 Cairo on the 1st the UTC month is still the old one)
  const c = cairoYmd(at.date.getTime()) // 'YYYY-MM-DD' in Cairo
  const y = c.slice(0, 4)
  switch (frequency) {
    case 'MONTHLY': return c.slice(0, 7)
    case 'PER_LEVEL': return at.levelId ? `L:${at.levelId}` : null
    case 'YEARLY': return `Y:${y}`
    case 'ONCE': return 'ONCE'
    case 'MANUAL': return null
  }
}

export interface ChargeLite { onUnpaid: string; graceUntil?: Date | string | null; /** S973: the fee of this period was given back then */ refundedAt?: Date | string | null; invoice: { status: string; dueDate: Date | string; totalAmount: number; paidAmount: number } }
const at = (d: Date | string) => new Date(d).getTime()
export const isUnpaid = (i: ChargeLite['invoice']) => ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(i.status) && i.totalAmount - i.paidAmount > 0.001

/** Which consequences are active for a student: from charges whose invoice is still unpaid after its due date. */
export function activeConsequences(charges: ChargeLite[], now = new Date()): Set<OnUnpaid> {
  const out = new Set<OnUnpaid>()
  for (const c of charges) {
    if (!isUnpaid(c.invoice) || at(c.invoice.dueDate) >= now.getTime()) continue
    if (c.onUnpaid === 'LOCK_LMS' && lockAt(c) >= now.getTime()) continue // S963: staff opened the lessons for some days
    out.add(c.onUnpaid as OnUnpaid)
  }
  return out
}

// ── the lessons lock (S960–S963, owner 14/12) ───────────────────────────────────────────────────────────────

/** The family is warned this many days before the lessons close. */
export const LOCK_WARN_DAYS = [3, 1] as const
/** «Open for a week» */
export const GRACE_DAYS = 7

/** The moment this charge closes the lessons: its due date (or the moment the fee was given back), or the end of the days staff gave. */
export const lockAt = (c: Pick<ChargeLite, 'graceUntil' | 'invoice' | 'refundedAt'>) => Math.max(c.refundedAt ? at(c.refundedAt) : at(c.invoice.dueDate), c.graceUntil ? at(c.graceUntil) : 0)

const cairoYmd = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms))
/** Calendar days (Cairo) from now until that moment: 0 = today. */
export const daysUntil = (ms: number, now = new Date()) => Math.round((Date.parse(cairoYmd(ms)) - Date.parse(cairoYmd(now.getTime()))) / 86_400_000)

/**
 * The lessons lock from the unpaid LOCK_LMS charges: LOCKED = at least one is past its moment; SOON = the first one
 * closes within 3 days; null = nothing to say. `due` = the charges that cause it (what to pay to open again).
 */
export function lockState<T extends ChargeLite>(charges: T[], now = new Date()): { state: 'LOCKED' | 'SOON'; lockAt: Date; due: T[] } | null {
  const open = charges.filter((c) => c.onUnpaid === 'LOCK_LMS' && (isUnpaid(c.invoice) || !!c.refundedAt))
  const locked = open.filter((c) => lockAt(c) < now.getTime())
  if (locked.length) return { state: 'LOCKED', lockAt: new Date(Math.min(...locked.map(lockAt))), due: locked }
  const soon = open.filter((c) => daysUntil(lockAt(c), now) <= LOCK_WARN_DAYS[0])
  if (soon.length) return { state: 'SOON', lockAt: new Date(Math.min(...soon.map(lockAt))), due: soon }
  return null
}

/** A group whose lessons stay open although the fee is unpaid: a finished one (setting), or a recorded course without this fee. */
export function lockSpares(group: { kind?: string | null; finished: boolean }, s: { keepFinishedOpen: boolean; recordedExempt: boolean }) {
  return (group.finished && s.keepFinishedOpen) || (group.kind === 'RECORDED' && s.recordedExempt)
}

// ── S973 (owner 14/12): a platform fee that was given back = a month that is not paid ─────────────────────────

/** The money of this paid invoice went back to the family (all of it, or most of it when a refund rule keeps a small part). */
export const givenBack = (i: { status: string; paidAmount: number; refundedAmount: number }) => i.status === 'PAID' && i.paidAmount > 0 && i.refundedAmount > 0.001 && i.refundedAmount * 2 >= i.paidAmount

/** When the period of a charge ends (Cairo midnight): the month, the year; null = no end (a level, once). A fee added by hand counts for its month. */
export function periodEnd(key: string, createdAt: Date | string): Date | null {
  const year = /^Y:(\d{4})/.exec(key)
  if (year) return cairoMonthStart(`${Number(year[1]) + 1}-01`)
  const month = /^(\d{4})-(\d{2})/.exec(key.startsWith('M:') ? cairoYmd(at(createdAt)) : key)
  return month ? cairoMonthStart(month[2] === '12' ? `${Number(month[1]) + 1}-01` : `${month[1]}-${String(Number(month[2]) + 1).padStart(2, '0')}`) : null
}

export interface PeriodCharge extends ChargeLite { feeTypeId: string; periodKey: string; createdAt: Date | string; invoice: ChargeLite['invoice'] & { refundedAmount: number } }

/** The refund that still keeps the lessons closed before this charge: same fee, given back, its period not over. */
export function refundBefore<T extends PeriodCharge>(all: T[], c: Pick<PeriodCharge, 'feeTypeId' | 'createdAt'>, now = new Date()): T | null {
  const earlier = all.filter((x) => x.feeTypeId === c.feeTypeId && at(x.createdAt) < at(c.createdAt)).sort((a, b) => at(b.createdAt) - at(a.createdAt))
  const last = earlier.find((x) => !isUnpaid(x.invoice)) // the last one that was paid: still paid, or given back?
  if (!last?.refundedAt || !givenBack(last.invoice)) return null
  const end = periodEnd(last.periodKey, last.createdAt)
  return end && end.getTime() <= now.getTime() ? null : last
}

/**
 * What can close the lessons, from ALL the charges of one student (`refundedAt` filled for the platform fees given back):
 * every unpaid one — already closed when the fee before it was given back — and a given-back one nothing replaced yet.
 */
export function lockingCharges<T extends PeriodCharge>(all: T[], now = new Date()): T[] {
  return all.flatMap((c) => {
    if (isUnpaid(c.invoice)) return [{ ...c, refundedAt: refundBefore(all, c, now)?.refundedAt ?? null }]
    const replaced = all.some((x) => x.feeTypeId === c.feeTypeId && at(x.createdAt) > at(c.createdAt))
    return !replaced && refundBefore(all, { feeTypeId: c.feeTypeId, createdAt: new Date(at(c.createdAt) + 1) }, now) ? [c] : []
  })
}

export interface LockSpan { from: Date; to: Date }

/** S968: the times the lessons were really closed for one charge (the «open for a week» days are not closed). paidAt null = still unpaid. */
export function lockedSpans(c: { dueDate: Date | string; graceUntil?: Date | string | null; paidAt: Date | string | null }, now = new Date()): LockSpan[] {
  const due = at(c.dueDate), end = c.paidAt ? at(c.paidAt) : now.getTime()
  const raw = c.graceUntil ? [[due, Math.min(end, at(c.graceUntil) - GRACE_DAYS * 86_400_000)], [Math.max(due, at(c.graceUntil)), end]] : [[due, end]]
  return raw.filter(([a, b]) => b > a).map(([a, b]) => ({ from: new Date(a), to: new Date(b) }))
}

/** S968: a homework whose time ran while the lessons were closed gets that time back. openAt = when the homework opened. */
export function dueAfterLock(dueAt: Date, openAt: Date, spans: LockSpan[]): Date {
  // spans that touch each other (two unpaid fees) count once
  const list: { from: number; to: number }[] = []
  for (const s of [...spans].sort((a, b) => a.from.getTime() - b.from.getTime())) {
    const last = list[list.length - 1], from = Math.max(s.from.getTime(), openAt.getTime()), to = s.to.getTime()
    if (to <= from) continue
    if (last && from <= last.to) last.to = Math.max(last.to, to)
    else list.push({ from, to })
  }
  let due = dueAt.getTime()
  for (const s of list) if (s.from < due) due += s.to - s.from
  return new Date(due)
}

export type LockOutcome = 'EARLY' | 'AFTER_WARNING' | 'AFTER_LOCK' | 'LOCKED' | 'WAITING' | 'REFUNDED'
/** S970: how one platform fee ended — paid before any warning / after the warning / only after the lock, or still closed / not due yet. */
export function lockOutcome(c: { dueDate: Date | string; graceUntil?: Date | string | null; paidAt: Date | string | null }, now = new Date()): LockOutcome {
  const closes = Math.max(at(c.dueDate), c.graceUntil ? at(c.graceUntil) : 0)
  if (!c.paidAt) return closes < now.getTime() ? 'LOCKED' : 'WAITING'
  const paid = new Date(c.paidAt)
  if (paid.getTime() > closes) return 'AFTER_LOCK'
  return daysUntil(at(c.dueDate), paid) > LOCK_WARN_DAYS[0] ? 'EARLY' : 'AFTER_WARNING'
}

export interface FeesSettings {
  /** what the wallet pays first when both are open: the fees or the monthly price */
  payFirst: 'FEES' | 'TUITION'
  /** S960: an unpaid platform fee does not close the lessons of a finished course (revision). Off (owner 14/12): while the fee is unpaid no lesson shows, old or new */
  keepFinishedOpen: boolean
  /** S971: one day before the lessons close, a wallet that covers the platform fee pays it by itself (owner said yes 15/12: ON by default) */
  walletBeforeLock: boolean
}
export const DEFAULT_FEES_SETTINGS: FeesSettings = { payFirst: 'TUITION', keepFinishedOpen: false, walletBeforeLock: true }
