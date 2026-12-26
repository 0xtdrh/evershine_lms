/**
 * Refunds + student wallet. Server-only. Design: docs/design-discounts.md part 3.
 *
 * Owner's rules (2026-10-02):
 *  - allowed or not per scope (all / track / course / level / group) — RefundRule,
 *    the most specific rule wins
 *  - the sessions already consumed are deducted (attended, or held — per rule)
 *    and an admin fee (fixed or % of what was paid)
 *  - the result is cash back OR credit in the student's wallet
 *  - anyone with refunds:approve approves; refunds:create only requests
 *  - the teacher's % is computed on what the company keeps (paid - refunded)
 * Accounting: P&L income = payments - approved refunds (by approval date).
 * Wallet credit comes back as income when the wallet pays an invoice, so
 * nothing is counted twice.
 */

import { lessonsUsed } from '@/lib/recorded/rules'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getSetting } from '@/lib/settings/app-settings'
import { DEFAULT_TREASURY_SETTINGS, refundNeedsTwo, type TreasurySettings } from '@/lib/treasury/rules'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import { isUniqueConflictOn } from '@/lib/ids/sequence'
import { takeNumber } from '@/lib/ids/counter'
import { groupContext, type GroupContext } from '@/lib/discounts/engine'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { lockInvoice } from '@/lib/fees/guarded-payment'
import { PaymentRefusedError, recordPayment } from '@/lib/fees/record-payment'
import { notifySeatFreed } from '@/lib/groups/capacity'
import { notifyFamilies } from '@/lib/notifications/events'
import { retryTx } from '@/lib/db/retry' // money deep check 28/11: a conflict at the same moment runs again instead of a 500

type Db = Prisma.TransactionClient | typeof prisma
const round2 = (n: number) => Math.round(n * 100) / 100

// ── rules ───────────────────────────────────────────────────────────────────
export interface ResolvedRule {
  id: string | null
  scopeType: string
  allowed: boolean
  adminFeeType: 'FIXED' | 'PERCENT'
  adminFeeValue: number
  deductBasis: 'ATTENDED' | 'HELD'
  /** a02 M3: allowed only up to N days before the first session, closed once it started */
  untilDaysBeforeFirst?: number | null
}
/** No rule at all: refunds allowed, no admin fee, attended sessions deducted. */
export const DEFAULT_REFUND_RULE: ResolvedRule = { id: null, scopeType: 'ALL', allowed: true, adminFeeType: 'FIXED', adminFeeValue: 0, deductBasis: 'ATTENDED' }

const SPECIFICITY = ['GROUP', 'LEVEL', 'COURSE', 'TRACK', 'ONE_TO_ONE', 'RECORDED', 'MODE', 'CAMPUS', 'PARTNER', 'ALL']

/**
 * S974 (owner 15/12): a platform-fee invoice follows its OWN line «PLATFORM» in the refund rules, never the company rule
 * (the company's «refunds not allowed» must not block giving a platform fee back). No such line = allowed, no fee.
 */
export const PLATFORM_DEFAULT_RULE: ResolvedRule = { id: null, scopeType: 'PLATFORM', allowed: true, adminFeeType: 'FIXED', adminFeeValue: 0, deductBasis: 'ATTENDED' }

/** Events (owner 18/12): an event invoice follows its own line «EVENT»; no such line = allowed, no fee. */
export const EVENT_DEFAULT_RULE: ResolvedRule = { id: null, scopeType: 'EVENT', allowed: true, adminFeeType: 'FIXED', adminFeeValue: 0, deductBasis: 'ATTENDED' }

export async function resolveRefundRule(db: Db, ctx: GroupContext | null, opts?: { platform?: boolean; event?: boolean }): Promise<ResolvedRule> {
  const rules = await db.refundRule.findMany()
  if (opts?.event) {
    const e = rules.find((r) => r.scopeType === 'EVENT')
    return e ? { id: e.id, scopeType: 'EVENT', allowed: e.allowed, adminFeeType: e.adminFeeType === 'PERCENT' ? 'PERCENT' : 'FIXED', adminFeeValue: Number(e.adminFeeValue), deductBasis: 'ATTENDED' } : EVENT_DEFAULT_RULE
  }
  if (opts?.platform) {
    const p = rules.find((r) => r.scopeType === 'PLATFORM')
    return p ? { id: p.id, scopeType: 'PLATFORM', allowed: p.allowed, adminFeeType: p.adminFeeType === 'PERCENT' ? 'PERCENT' : 'FIXED', adminFeeValue: Number(p.adminFeeValue), deductBasis: 'ATTENDED' } : PLATFORM_DEFAULT_RULE
  }
  const matches = rules.filter((r) => {
    if (r.scopeType === 'ALL') return true
    if (!ctx) return false
    if (r.scopeType === 'GROUP') return r.scopeId === ctx.classSectionId
    if (r.scopeType === 'LEVEL') return r.scopeId === ctx.levelId
    if (r.scopeType === 'COURSE') return r.scopeId === ctx.subjectId
    if (r.scopeType === 'TRACK') return r.scopeId === ctx.trackId
    if (r.scopeType === 'ONE_TO_ONE') return ctx.kind === 'ONE_TO_ONE'
    if (r.scopeType === 'RECORDED') return ctx.kind === 'RECORDED'
    if (r.scopeType === 'MODE') return r.scopeId === ctx.mode
    if (r.scopeType === 'CAMPUS') return r.scopeId === ctx.campusId
    if (r.scopeType === 'PARTNER') return !!ctx.partnerId && r.scopeId === ctx.partnerId
    return false
  })
  matches.sort((a, b) => SPECIFICITY.indexOf(a.scopeType) - SPECIFICITY.indexOf(b.scopeType))
  const r = matches[0]
  if (!r) return DEFAULT_REFUND_RULE
  return {
    id: r.id,
    scopeType: r.scopeType,
    allowed: r.allowed,
    adminFeeType: r.adminFeeType === 'PERCENT' ? 'PERCENT' : 'FIXED',
    adminFeeValue: Number(r.adminFeeValue),
    deductBasis: r.deductBasis === 'HELD' ? 'HELD' : 'ATTENDED',
    untilDaysBeforeFirst: r.untilDaysBeforeFirst,
  }
}

/**
 * a02 M3: a rule "until N days before the first session": closed once the group started; before that open until
 * N days before its next weekly session. Pure. No schedule yet = still open.
 */
export function refundWindowOpen(i: { until: number | null | undefined; started: boolean; slots: unknown; today: string }): boolean {
  if (i.until == null) return true
  if (i.started) return false
  const days = (Array.isArray(i.slots) ? (i.slots as { dayOfWeek?: number }[]) : []).map((s) => s.dayOfWeek).filter((d): d is number => typeof d === 'number')
  if (!days.length) return true
  const wd = new Date(`${i.today}T00:00:00Z`).getUTCDay()
  const daysToFirst = Math.min(...days.map((d) => (d - wd + 7) % 7))
  return daysToFirst >= i.until
}

// ── suggestion (pure maths kept separate for tests) ─────────────────────────
export interface RefundCalcInput {
  netPaid: number
  invoiceTotal: number
  sessionsInCycle: number | null
  sessionsCounted: number
  rule: Pick<ResolvedRule, 'adminFeeType' | 'adminFeeValue'>
}
export interface RefundCalc {
  netPaid: number
  perSession: number
  sessionsCounted: number
  deduction: number
  adminFee: number
  suggested: number
}

/** paid - (sessions x price per session) - admin fee, never below zero. */
export function computeRefundSuggestion(i: RefundCalcInput): RefundCalc {
  const perSession = i.sessionsInCycle && i.sessionsInCycle > 0 ? round2(i.invoiceTotal / i.sessionsInCycle) : 0
  const deduction = round2(Math.min(i.netPaid, perSession * i.sessionsCounted))
  const fee = i.rule.adminFeeType === 'PERCENT' ? (i.netPaid * i.rule.adminFeeValue) / 100 : i.rule.adminFeeValue
  const adminFee = round2(Math.min(Math.max(0, fee), Math.max(0, i.netPaid - deduction)))
  return { netPaid: round2(i.netPaid), perSession, sessionsCounted: i.sessionsCounted, deduction, adminFee, suggested: round2(Math.max(0, i.netPaid - deduction - adminFee)) }
}

export interface RefundSuggestion extends RefundCalc {
  invoiceId: string
  studentId: string
  allowed: boolean
  rule: ResolvedRule
  /** a02 M4: OPENED = lessons of a recorded course */
  basis: 'ATTENDED' | 'HELD' | 'OPENED'
  sessionsInCycle: number | null
  pending: number
  maxRefundable: number
}

/** S974: a fees invoice whose every charge is a platform fee (an invoice mixing other fees follows the normal rules). */
export async function isPlatformFeeInvoice(db: Db, invoiceId: string): Promise<boolean> {
  const charges = await db.studentFeeCharge.findMany({ where: { invoiceId }, select: { feeTypeId: true } })
  if (!charges.length) return false
  const ids = [...new Set(charges.map((c) => c.feeTypeId))]
  const platform = await db.feeType.count({ where: { id: { in: ids }, isPlatform: true } })
  return platform === ids.length
}

/** Events: the invoice of an event booking or of a private event (a birthday). */
export async function isEventInvoice(db: Db, invoiceId: string): Promise<boolean> {
  return (await db.eventBooking.count({ where: { invoiceId } })) > 0 || (await db.eventHost.count({ where: { invoiceId } })) > 0
}

export async function suggestRefund(invoiceId: string, db: Db = prisma): Promise<RefundSuggestion | null> {
  const inv = await db.feeInvoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true, studentId: true, totalAmount: true, paidAmount: true, refundedAmount: true, classSectionId: true, cycleNumber: true, createdAt: true, sessionsBilled: true,
      classSection: { select: { cycleSessions: true, startDate: true, scheduleSlots: true, kind: true, accessPlan: true, accessEndsAt: true, accessApplied: true } },
      level: { select: { numberOfSessions: true, numberOfMonths: true, pricingType: true } },
    },
  })
  if (!inv) return null
  const ctx = inv.classSectionId ? await groupContext(db, inv.classSectionId) : null
  const event = !inv.classSectionId && (await isEventInvoice(db, inv.id))
  const rule = await resolveRefundRule(db, ctx, { event, platform: !inv.classSectionId && !event && (await isPlatformFeeInvoice(db, inv.id)) })
  const netPaid = round2(Number(inv.paidAmount) - Number(inv.refundedAmount))
  const pendingAgg = await db.refund.aggregate({ where: { invoiceId, status: 'PENDING' }, _sum: { amount: true } })
  const pending = round2(Number(pendingAgg._sum.amount ?? 0))

  let sessionsCounted = 0
  const sessionsInCycle = inv.sessionsBilled ?? (inv.level ? sessionsPerCycle(inv.level, inv.classSection?.cycleSessions) : null)
  const recorded = inv.classSection?.kind === 'RECORDED'
  if (inv.classSectionId && recorded) {
    // a recorded course has no attendance: the lessons opened since this invoice count
    const scope = { studentId: inv.studentId, classSectionId: inv.classSectionId }
    const [views, ticks] = await Promise.all([
      db.lessonView.findMany({ where: { ...scope, createdAt: { gte: inv.createdAt } }, select: { sessionId: true }, distinct: ['sessionId'] }),
      db.lessonProgress.findMany({ where: { ...scope, completedAt: { gte: inv.createdAt } }, select: { sessionId: true }, distinct: ['sessionId'] }),
    ])
    sessionsCounted = lessonsUsed({ opened: new Set([...views, ...ticks].map((r) => r.sessionId)).size, total: sessionsInCycle ?? 0, plan: inv.classSection!.accessPlan, cycle: inv.cycleNumber, applied: inv.classSection!.accessApplied ?? 0, endsAt: inv.classSection!.accessEndsAt }, new Date())
  } else if (inv.classSectionId) {
    if (rule.deductBasis === 'HELD') {
      const dates = await db.enrollmentAttendanceRecord.findMany({
        where: { studentEnrollment: { classSectionId: inv.classSectionId }, ...(inv.sessionsBilled && { createdAt: { gte: inv.createdAt } }) }, // S2506: he came in the middle
        select: { attendanceDate: true },
        distinct: ['attendanceDate'],
      })
      sessionsCounted = dates.length
    } else {
      sessionsCounted = await db.enrollmentAttendanceRecord.count({
        where: { studentEnrollment: { classSectionId: inv.classSectionId, studentId: inv.studentId }, status: { in: ['PRESENT', 'LATE'] } },
      })
    }
  }
  // S2742: the whole level was paid at once → what he took counts at the full monthly price, in every month of the level
  const level = await (await import('@/lib/family-packages/engine')).levelInvoiceUse(invoiceId, db)
  if (level) sessionsCounted = level.taken
  const calc = computeRefundSuggestion({ netPaid, invoiceTotal: level ? level.fullPrice : Number(inv.totalAmount), sessionsInCycle: level ? level.sessions : sessionsInCycle, sessionsCounted, rule })
  return {
    ...calc,
    invoiceId: inv.id,
    studentId: inv.studentId,
    allowed: rule.allowed && refundWindowOpen({ until: rule.untilDaysBeforeFirst, started: !!inv.classSection?.startDate, slots: inv.classSection?.scheduleSlots, today: cairoToday() }),
    rule,
    basis: recorded ? 'OPENED' : rule.deductBasis,
    sessionsInCycle: level ? level.sessions : sessionsInCycle,
    pending,
    maxRefundable: round2(Math.max(0, netPaid - pending)),
  }
}

// ── request / approve / reject ──────────────────────────────────────────────
const getTreasurySettings = () => getSetting<TreasurySettings>('treasury.settings', DEFAULT_TREASURY_SETTINGS)
export const canApproveRefunds = (role: string) => checkPermission(role as never, 'refunds', 'approve')

export type RefundOutcome = { ok: true; refundId: string; status: string; refundNumber: string | null } | { ok: false; status: number; message: string }

/** S1319 (owner 18/12): what may go back as CASH = real money paid on the invoice (staff / proof / online) minus cash already
 * given back. Money the wallet paid (referral reward, bonus, old refund credit, top-ups) goes back to the wallet only; the
 * real part can then leave through a normal withdrawal, which never lets the reward out. */
export async function cashRefundable(invoiceId: string, db: Db = prisma): Promise<number> {
  const [real, cash] = await Promise.all([
    db.feePayment.aggregate({ where: { invoiceId, status: 'COMPLETED', source: { not: 'WALLET' } }, _sum: { amount: true } }),
    db.refund.aggregate({ where: { invoiceId, status: 'APPROVED', method: 'CASH' }, _sum: { amount: true } }),
  ])
  return Math.max(0, round2(Number(real._sum.amount ?? 0) - Number(cash._sum.amount ?? 0)))
}

const cashTooMuch = (max: number) => `Only ${max} EGP of this invoice was paid in real money and can go back as cash; the rest was paid from the wallet and goes back to the wallet · المسموح يرجع كاش ${max} جنيه بس (اللي اتدفع فلوس فعلاً)، والباقي اتدفع من المحفظة ويرجع للمحفظة`

export async function requestRefund(input: {
  /** the whole event was cancelled by TechNova: the money goes back whatever the refund rules say */
  ignoreRule?: boolean
  invoiceId: string
  amount: number
  method: 'CASH' | 'WALLET'
  payoutMethod?: string | null
  reason?: string | null
  withdrawStudent?: boolean
  userId: string
  role: string
}): Promise<RefundOutcome> {
  const s = await suggestRefund(input.invoiceId)
  if (!s) return { ok: false, status: 404, message: 'Invoice not found' }
  if (!s.allowed && !input.ignoreRule) return { ok: false, status: 403, message: 'Refunds are not allowed for this group (refund rules)' }
  const amount = round2(input.amount)
  if (!(amount > 0)) return { ok: false, status: 400, message: 'The amount must be more than zero' }
  if (amount > s.maxRefundable + 0.001) return { ok: false, status: 400, message: `The most that can be refunded is ${s.maxRefundable} EGP` }
  if (input.method === 'CASH' && !input.payoutMethod) return { ok: false, status: 400, message: 'Choose how the money is given back' }
  if (input.method === 'CASH') {
    const max = await cashRefundable(s.invoiceId)
    if (amount > max + 0.001) return { ok: false, status: 400, message: cashTooMuch(max) }
  }

  const refund = await prisma.refund.create({
    data: {
      invoiceId: s.invoiceId,
      studentId: s.studentId,
      suggestedAmount: s.suggested,
      amount,
      method: input.method,
      payoutMethod: input.method === 'CASH' ? input.payoutMethod ?? null : null,
      reason: input.reason ?? null,
      withdrawStudent: !!input.withdrawStudent,
      calc: { netPaid: s.netPaid, perSession: s.perSession, sessionsCounted: s.sessionsCounted, basis: s.basis, deduction: s.deduction, adminFee: s.adminFee, rule: s.rule.scopeType } as Prisma.InputJsonValue,
      requestedById: input.userId,
    },
  })
  // Someone who can approve does not need to ask anyone.
  // S2615 (owner 25/12): … unless it is a big one in cash, which a second person approves (Super Admin excepted)
  if (canApproveRefunds(input.role) && (input.role === 'SUPER_ADMIN' || (!refundNeedsTwo({ method: input.method, amount }, await getTreasurySettings()) && (await (await import('@/lib/approvals/engine')).mayAlone({ id: input.userId, role: input.role }, 'refunds:approve', 'REFUND', amount))))) return approveRefund(refund.id, input.userId) // S2683: within his own limit
  await notifyRefundApprovers(refund.id, amount, input.userId)
  return { ok: true, refundId: refund.id, status: 'PENDING', refundNumber: null }
}

/** TN-RFND-YYYY-NNNNN from the locked counter (lib/ids/counter.ts). */
export async function nextRefundNumber(db: Db, opts: { resync?: boolean } = {}) {
  return takeNumber(db, { prefix: `TN-RFND-${new Date().getFullYear()}-`, pad: 5, table: 'Refund', column: 'refundNumber' }, opts)
}

/** `role`: a person pressing «approve» (S2615: never his own big cash refund). `quiet`: S940 (owner 15/12) — the caller sends ONE message that already says the money came back (e.g. a cancelled group) */
export async function approveRefund(refundId: string, userId: string, opts: { quiet?: boolean; role?: string } = {}): Promise<RefundOutcome> {
  try {
    const of = await prisma.refund.findUnique({ where: { id: refundId }, select: { invoiceId: true } })
    const treasury = await getTreasurySettings()
    const out = await retryTx(async (tx) => {
      if (of) await lockInvoice(tx, of.invoiceId) // before any read: a payment cancelled at the same moment is seen
      const r = await tx.refund.findUnique({ where: { id: refundId } })
      if (!r) throw new RefundError(404, 'Refund not found')
      if (r.status !== 'PENDING') throw new RefundError(409, 'This refund was already handled')
      const inv = await tx.feeInvoice.findUnique({ where: { id: r.invoiceId }, select: { paidAmount: true, refundedAmount: true, classSectionId: true } })
      if (!inv) throw new RefundError(404, 'Invoice not found')
      const amount = Number(r.amount)
      if (opts.role && opts.role !== 'SUPER_ADMIN' && r.requestedById === userId && refundNeedsTwo({ method: r.method, amount }, treasury)) throw new RefundError(403, 'You asked for this refund, so another person approves it · إنت اللي طلبت الاسترداد ده، فلازم حد تاني يوافق عليه')
      const netPaid = Number(inv.paidAmount) - Number(inv.refundedAmount)
      if (amount > netPaid + 0.001) throw new RefundError(409, 'The invoice no longer has that much paid on it')
      if (r.method === 'CASH') { const max = await cashRefundable(r.invoiceId, tx); if (amount > max + 0.001) throw new RefundError(409, cashTooMuch(max)) } // S1319

      // Guarded update: refundedAmount must still be what we read.
      const upd = await tx.feeInvoice.updateMany({
        where: { id: r.invoiceId, refundedAmount: inv.refundedAmount },
        data: { refundedAmount: { increment: amount } },
      })
      if (upd.count !== 1) throw new RefundError(409, 'The invoice was just changed; try again')

      let refundNumber = ''
      for (let attempt = 0; ; attempt++) {
        refundNumber = await nextRefundNumber(tx, { resync: attempt > 0 })
        try {
          const took = await tx.refund.updateMany({ where: { id: refundId, status: 'PENDING' }, data: { status: 'APPROVED', approvedById: userId, approvedAt: new Date(), refundNumber } })
          if (took.count !== 1) throw new RefundError(409, 'This refund was already handled') // rejected in between
          break
        } catch (err) {
          if (attempt < 4 && isUniqueConflictOn(err, 'refundNumber')) continue
          throw err
        }
      }
      if (r.method === 'WALLET') {
        await tx.walletTransaction.create({
          data: { studentId: r.studentId, amount, type: 'REFUND', refundId, note: `Refund ${refundNumber}`, createdById: userId },
        })
      }
      // Student fee summary (denormalised), never below zero.
      const st = await tx.student.findUnique({ where: { id: r.studentId }, select: { paidAmount: true } })
      await tx.student.update({ where: { id: r.studentId }, data: { paidAmount: Math.max(0, Number(st?.paidAmount ?? 0) - amount) } })
      if (r.withdrawStudent && inv.classSectionId) {
        await tx.studentEnrollment.updateMany({
          where: { studentId: r.studentId, classSectionId: inv.classSectionId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, // hunt 18/12: a held seat is let go too
          data: { status: 'WITHDRAWN', withdrawalReason: 'REFUND' },
        })
      }
      await tx.auditLog.create({
        data: {
          userId, action: 'UPDATE', entityType: 'Refund', entityId: refundId,
          changes: { status: 'APPROVED', refundNumber, amount, method: r.method, invoiceId: r.invoiceId, withdrawStudent: r.withdrawStudent },
        },
      })
      return { studentId: r.studentId, invoiceId: r.invoiceId, method: r.method, amount, requestedById: r.requestedById, refundNumber, withdrewFrom: r.withdrawStudent && inv.classSectionId ? inv.classSectionId : null }
    })
    if (out.requestedById !== userId) await notifyUser(out.requestedById, 'Refund approved', `Refund ${out.refundNumber} was approved`, refundId, { title: 'الاسترداد اتوافق عليه', message: `الاسترداد ${out.refundNumber} اتوافق عليه` })
    if (out.withdrewFrom) await notifySeatFreed(out.withdrewFrom)
    // owner 7/12: a friend who got all the money back no longer earns the referral reward
    await (await import('@/lib/referrals/engine')).takeBackReferralIfRefunded(out.studentId, userId)
    // fixes 15/11 (I/J): the family hears that the money came back (S940: unless the caller tells them itself)
    if (!opts.quiet) {
      const m = Number(out.amount).toLocaleString('en-US', { maximumFractionDigits: 2 })
      const toWallet = out.method === 'WALLET'
      // S973 (owner 14/12): a month whose platform fee was given back is not paid — its lessons close, and the family is told here
      const closes = await (await import('@/lib/fees-extra/lock')).refundCloses(out.invoiceId).catch(() => false)
      const extra = closes ? [' It was the platform fee, so the lessons on the platform are closed for now.', ' دي كانت رسوم المنصة، فالدروس على المنصة مقفولة مؤقتًا.'] : ['', '']
      await notifyFamilies([out.studentId], 'REFUND_DONE', (st) => ({
        title: 'Money refunded', titleAr: 'فلوس رجعت',
        message: (toWallet ? `${m} EGP for ${st.firstName} went back to the wallet (${out.refundNumber}).` : `${m} EGP for ${st.firstName} was given back (${out.refundNumber}).`) + extra[0],
        messageAr: (toWallet ? `رجع ${m} ج.م في محفظة ${st.firstName} (${out.refundNumber}).` : `اترجع ${m} ج.م لـ ${st.firstName} (${out.refundNumber}).`) + extra[1],
        relatedId: refundId,
      }))
    }
    return { ok: true, refundId, status: 'APPROVED', refundNumber: out.refundNumber }
  } catch (err) {
    if (err instanceof RefundError) return { ok: false, status: err.status, message: err.message }
    throw err
  }
}

export async function rejectRefund(refundId: string, userId: string, reason?: string | null): Promise<RefundOutcome> {
  const r = await prisma.refund.findUnique({ where: { id: refundId } })
  if (!r) return { ok: false, status: 404, message: 'Refund not found' }
  if (r.status !== 'PENDING') return { ok: false, status: 409, message: 'This refund was already handled' }
  const rej = await prisma.refund.updateMany({ where: { id: refundId, status: 'PENDING' }, data: { status: 'REJECTED', approvedById: userId, approvedAt: new Date(), rejectedReason: reason ?? null } })
  if (rej.count !== 1) return { ok: false, status: 409, message: 'This refund was already handled' }
  await prisma.auditLog.create({ data: { userId, action: 'UPDATE', entityType: 'Refund', entityId: refundId, changes: { status: 'REJECTED', reason } } })
  if (r.requestedById !== userId) await notifyUser(r.requestedById, 'Refund rejected', reason ?? '', refundId, { title: 'الاسترداد اترفض', message: reason ?? '' })
  return { ok: true, refundId, status: 'REJECTED', refundNumber: null }
}

class RefundError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

// ── wallet ──────────────────────────────────────────────────────────────────
export async function walletBalance(studentId: string, db: Db = prisma): Promise<number> {
  if (db !== prisma) {
    // Money check 28/11: inside a transaction that is about to take money out, the balance is read with a LOCK on this
    // wallet's rows (latest committed rows, not the transaction's old snapshot). Two withdrawals / wallet payments /
    // transfers of the same wallet at the same moment now wait for each other, so the wallet can never go below zero.
    const rows = await (db as Prisma.TransactionClient).$queryRaw<{ s: unknown }[]>`SELECT COALESCE(SUM(amount), 0) AS s FROM WalletTransaction WHERE studentId = ${studentId} FOR UPDATE`
    return round2(Number(rows[0]?.s ?? 0))
  }
  const agg = await db.walletTransaction.aggregate({ where: { studentId }, _sum: { amount: true } })
  return round2(Number(agg._sum.amount ?? 0))
}

export const WALLET_METHOD = 'Wallet'

/** Pays an invoice from the student's wallet (all of the balance needed, or `amount`). */
export async function payFromWallet(invoiceId: string, userId: string, amount?: number, opts: { remarks?: string; allowPartial?: boolean } = {}) {
  const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { studentId: true, totalAmount: true, paidAmount: true } })
  if (!inv) return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Invoice not found' }
  const balance = await walletBalance(inv.studentId)
  const remaining = round2(Number(inv.totalAmount) - Number(inv.paidAmount))
  const toPay = round2(Math.min(amount ?? remaining, remaining, balance))
  if (!(toPay > 0)) return { ok: false as const, code: 'REFUSED' as const, message: 'The wallet is empty' }
  return recordPayment({
    invoiceId,
    amount: toPay,
    method: WALLET_METHOD,
    source: 'WALLET',
    receivedBy: userId,
    remarks: opts.remarks ?? 'Paid from the student wallet',
    allowPartial: opts.allowPartial,
    onTx: async (tx, payment) => {
      // Check again inside the transaction, then take the money out of the wallet.
      const now = await walletBalance(inv.studentId, tx)
      if (now + 0.001 < payment.amount) throw new PaymentRefusedError('Not enough money in the wallet')
      await tx.walletTransaction.create({
        data: { studentId: inv.studentId, amount: -payment.amount, type: 'PAYMENT', paymentId: payment.id, note: 'Invoice payment', createdById: userId },
      })
    },
  })
}

// ── notifications (never break the main action) ─────────────────────────────
const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY'] as const
async function notifyRefundApprovers(refundId: string, amount: number, askedBy: string) {
  try {
    const roles = STAFF_ROLES.filter((r) => canApproveRefunds(r))
    const users = await prisma.user.findMany({ where: { role: { in: [...roles] }, isActive: true, id: { not: askedBy } }, select: { id: true } })
    if (users.length) {
      await prisma.notification.createMany({
        data: users.map((u) => ({ userId: u.id, title: 'Refund request', titleAr: 'طلب استرداد', message: `A refund of ${amount} EGP is waiting for approval`, messageAr: `استرداد ${amount} ج.م مستني الموافقة`, type: 'REFUND_REQUEST', relatedId: refundId })),
      })
    }
  } catch (err) {
    console.error('[REFUND_NOTIFY]', err)
  }
}
async function notifyUser(userId: string, title: string, message: string, relatedId: string, ar?: { title: string; message: string }) {
  try {
    await prisma.notification.create({ data: { userId, title, message, titleAr: ar?.title ?? null, messageAr: ar?.message ?? null, type: 'REFUND_REQUEST', relatedId } })
  } catch (err) {
    console.error('[REFUND_NOTIFY]', err)
  }
}
