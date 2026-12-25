/**
 * Wallet-first payments (phase B, docs/design-phase-b.md). Server-only.
 *
 *  - every payment passes through the wallet (recordPayment adds the top-up +
 *    payment pair); free top-ups: staff (cash / transfer at the branch, at
 *    once), parent proof upload (after approval), Paymob online (fee on top)
 *  - after a top-up and when a new invoice is created, open invoices are paid
 *    from the wallet automatically, oldest first; partly only when the group
 *    allows installments; refunded invoices and groups the student left are skipped
 *  - minimum top-up per scope (largest of the student's active groups)
 *  - withdrawals: allowed per scope, need approval, fee by payout method
 *  - sibling transfers (same parent), top-up promos (bonus = discount on the
 *    next invoice), low-balance alerts
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { cyclePrice } from '@/lib/pricing/group-price'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { isUniqueConflictOn } from '@/lib/ids/sequence'
import { payFromWallet, walletBalance } from '@/lib/refunds/engine'
import { logSystemContact } from '@/lib/contacts/contact-log'
import { createApprovedTopUp, nextWithdrawalNumber } from './numbers'
import { cairoToday } from '@/lib/dates/cairo'
import { retryTx } from '@/lib/db/retry' // money deep check 28/11: a conflict at the same moment runs again instead of a 500
import { REWARD_IN_NOTE, isRewardIn, rewardLeft, rewardPartOf, withdrawable } from './reward'

/** Owner 8/12: the part of this wallet that is referral reward (courses only, never cash). Inside a transaction call it
 *  AFTER walletBalance(.., tx), which already locked the wallet's rows. */
export async function walletReward(studentId: string, balance: number, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<number> {
  const rows = await db.walletTransaction.findMany({ where: { studentId, type: { in: ['REFERRAL', 'ADJUSTMENT', 'TRANSFER_IN', 'TRANSFER_OUT', 'PAYMENT', 'REFUND'] } }, select: { type: true, amount: true, note: true, topUpId: true, paymentId: true, refundId: true }, orderBy: { createdAt: 'asc' } })
  if (!rows.some((r) => isRewardIn({ ...r, amount: Number(r.amount) }))) return 0 // most wallets: nothing to follow
  const ids = (k: 'paymentId' | 'refundId') => rows.flatMap((r) => (r[k] ? [r[k]!] : []))
  const [paid, back] = await Promise.all([db.feePayment.findMany({ where: { id: { in: ids('paymentId') } }, select: { id: true, invoiceId: true } }), db.refund.findMany({ where: { id: { in: ids('refundId') } }, select: { id: true, invoiceId: true } })])
  const invoice = new Map([...paid, ...back].map((x) => [x.id, x.invoiceId]))
  return rewardLeft(rows.map((r) => ({ type: r.type, amount: Number(r.amount), note: r.note, topUpId: r.topUpId, invoiceId: invoice.get(r.refundId ?? r.paymentId ?? '') ?? null })), balance)
}

type Db = Prisma.TransactionClient | typeof prisma
const round2 = (n: number) => Math.round(n * 100) / 100
export { walletBalance }

// ── settings ────────────────────────────────────────────────────────────────
export interface TopUpPromo { id: string; minAmount: number; bonus: number; from: string | null; to: string | null; active: boolean }
export interface WalletSettings {
  /** Paymob fee paid by the parent, added on top: percent of the amount + fixed */
  paymobFeePercent: number
  paymobFeeFixed: number
  /** withdrawal fee per payout method name */
  withdrawFees: Record<string, { type: 'FIXED' | 'PERCENT'; value: number }>
  /** low-balance alert this many days before a month ends */
  lowBalanceDays: number
  promos: TopUpPromo[]
}
export const WALLET_DEFAULTS: WalletSettings = { paymobFeePercent: 0, paymobFeeFixed: 0, withdrawFees: {}, lowBalanceDays: 3, promos: [] }
export const getWalletSettings = () => getSetting<WalletSettings>('wallet.settings', WALLET_DEFAULTS)
export const saveWalletSettings = (v: WalletSettings, userId: string) => setSetting('wallet.settings', v, userId)

export function paymobFee(amount: number, s: Pick<WalletSettings, 'paymobFeePercent' | 'paymobFeeFixed'>) {
  if (!(amount > 0)) return 0
  return round2((amount * Math.max(0, s.paymobFeePercent || 0)) / 100 + Math.max(0, s.paymobFeeFixed || 0))
}

export function withdrawFee(amount: number, method: string, s: Pick<WalletSettings, 'withdrawFees'>) {
  const f = s.withdrawFees?.[method]
  if (!f || !(amount > 0)) return 0
  const v = f.type === 'PERCENT' ? (amount * f.value) / 100 : f.value
  return round2(Math.min(amount, Math.max(0, v)))
}

// ── rules (minimum top-up, withdrawals) ─────────────────────────────────────
const SPECIFICITY = ['GROUP', 'LEVEL', 'COURSE', 'TRACK', 'ALL']
interface Ctx { groupId: string; levelId: string | null; subjectId: string | null; trackId: string | null }

async function activeContexts(studentId: string, db: Db = prisma): Promise<Ctx[]> {
  const rows = await db.studentEnrollment.findMany({
    where: { studentId, status: 'ACTIVE', classSection: { status: 'ACTIVE' } },
    select: { classSection: { select: { id: true, levelId: true, level: { select: { subjectId: true, subject: { select: { trackId: true } } } } } } },
  })
  return rows.map((r) => ({ groupId: r.classSection.id, levelId: r.classSection.levelId, subjectId: r.classSection.level?.subjectId ?? null, trackId: r.classSection.level?.subject?.trackId ?? null }))
}

type Rule = { scopeType: string; scopeId: string | null; minAmount: Prisma.Decimal | null; allowed: boolean }
function bestRule(rules: Rule[], ctx: Ctx | null): Rule | null {
  const m = rules.filter((r) => {
    if (r.scopeType === 'ALL') return true
    if (!ctx) return false
    if (r.scopeType === 'GROUP') return r.scopeId === ctx.groupId
    if (r.scopeType === 'LEVEL') return r.scopeId === ctx.levelId
    if (r.scopeType === 'COURSE') return r.scopeId === ctx.subjectId
    if (r.scopeType === 'TRACK') return r.scopeId === ctx.trackId
    return false
  })
  m.sort((a, b) => SPECIFICITY.indexOf(a.scopeType) - SPECIFICITY.indexOf(b.scopeType))
  return m[0] ?? null
}

/** Minimum free top-up for a student: the largest of their active groups' rules (owner). */
export async function minimumTopUp(studentId: string): Promise<number> {
  const rules = await prisma.walletRule.findMany({ where: { kind: 'MIN_TOPUP' } })
  if (!rules.length) return 0
  const ctxs = await activeContexts(studentId)
  const values = (ctxs.length ? ctxs : [null]).map((c) => Number(bestRule(rules, c)?.minAmount ?? 0))
  return Math.max(0, ...values)
}

/** Withdrawals: allowed only if every active group's rule allows (no rule = allowed). */
export async function withdrawalAllowed(studentId: string): Promise<boolean> {
  const rules = await prisma.walletRule.findMany({ where: { kind: 'WITHDRAW' } })
  if (!rules.length) return true
  const ctxs = await activeContexts(studentId)
  return (ctxs.length ? ctxs : [null]).every((c) => bestRule(rules, c)?.allowed ?? true)
}

// ── automatic payment from the wallet ───────────────────────────────────────
/**
 * Pays the student's open invoices from the wallet: `preferInvoiceId` first,
 * then the oldest. Stops at the first invoice that cannot be paid (strict
 * oldest-first). Never throws. `exact` = the parent sent the money FOR that invoice: it goes first, before the
 * «fees first / month first» setting (14/12: a receipt for the platform fee was spent on the month and the lessons stayed closed).
 */
export async function autoPay(studentId: string, opts: { userId: string; preferInvoiceId?: string | null; exact?: boolean }) {
  const paid: { invoiceId: string; paymentId: string; amount: number; receiptNumber: string }[] = []
  try {
    const invoices = await prisma.feeInvoice.findMany({
      where: { studentId, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, refundedAmount: 0, paidAtPartner: false /* schools part هـ: paid at the school */ },
      select: { id: true, totalAmount: true, paidAmount: true, classSectionId: true, dueDate: true, createdAt: true, classSection: { select: { installmentsAllowed: true } } },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    })
    // Skip invoices of groups the student is no longer in. A seat held «after payment» (AWAITING_PAYMENT) counts:
    // the top-up must pay it so the child joins before the hold runs out (hunt 18/12).
    const active = new Set((await prisma.studentEnrollment.findMany({ where: { studentId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, select: { classSectionId: true } })).map((e) => e.classSectionId))
    const list = invoices.filter((i) => !i.classSectionId || active.has(i.classSectionId))
    // FIN-2: fees invoices first or the monthly price first (Settings → fees); inside that, the preferred one, then oldest
    const { feeInvoiceIds, getFeesSettings } = await import('@/lib/fees-extra/engine')
    const [feeIds, feeSettings] = await Promise.all([feeInvoiceIds(studentId), getFeesSettings()])
    const rank = (id: string) => (feeIds.has(id) ? (feeSettings.payFirst === 'FEES' ? 0 : 1) : (feeSettings.payFirst === 'FEES' ? 1 : 0))
    const exact = (id: string) => (opts.exact && id === opts.preferInvoiceId ? 0 : 1)
    list.sort((a, b) => exact(a.id) - exact(b.id) || rank(a.id) - rank(b.id) || (a.id === opts.preferInvoiceId ? -1 : b.id === opts.preferInvoiceId ? 1 : 0))
    // hunt 8/12: money waiting for a withdrawal the parent asked for stays in the wallet (it is not spent automatically)
    const pendingOut = Number((await prisma.walletWithdrawal.aggregate({ where: { studentId, status: 'PENDING' }, _sum: { amount: true } }))._sum.amount ?? 0)
    for (const inv of list) {
      const balance = round2((await walletBalance(studentId)) - pendingOut)
      if (balance <= 0.001) break
      const remaining = round2(Number(inv.totalAmount) - Number(inv.paidAmount))
      if (remaining <= 0) continue
      const partialOk = !inv.classSectionId || !!inv.classSection?.installmentsAllowed
      if (balance + 0.001 < remaining && !partialOk) break
      const amount = round2(Math.min(balance, remaining))
      const r = await payFromWallet(inv.id, opts.userId, amount, { remarks: 'Paid automatically from the wallet', allowPartial: true })
      if (!('payment' in r)) break
      paid.push({ invoiceId: inv.id, paymentId: r.payment.id, amount: r.amount, receiptNumber: r.receiptNumber })
    }
  } catch (err) {
    console.error('[WALLET_AUTOPAY]', err)
  }
  if (paid.length) await notifyAutoPaid(studentId, paid)
  return paid
}

/** Tells the parents that the wallet paid an invoice (type WALLET_PAYMENT, relatedId = paymentId → receipt link). Never throws. */
async function notifyAutoPaid(studentId: string, paid: { invoiceId: string; paymentId: string; amount: number; receiptNumber: string }[]) {
  try {
    const { isEventOn } = await import('@/lib/notifications/events')
    if (!(await isEventOn('WALLET_PAYMENT')) || (await (await import('@/lib/students/stop')).isDeceased(studentId))) return
    const s = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, guardians: { select: { userId: true } } } })
    if (!s?.guardians.length) return
    const invoices = await prisma.feeInvoice.findMany({ where: { id: { in: paid.map((p) => p.invoiceId) } }, select: { id: true, challanNumber: true, status: true, totalAmount: true, paidAmount: true } })
    const byId = new Map(invoices.map((i) => [i.id, i]))
    const balance = await walletBalance(studentId)
    const name = `${s.firstName} ${s.lastName}`.trim()
    const rows = paid.flatMap((p) => {
      const inv = byId.get(p.invoiceId)
      const left = inv ? round2(Number(inv.totalAmount) - Number(inv.paidAmount)) : 0
      const message = `${p.amount} EGP was paid from ${name}'s wallet for invoice ${inv?.challanNumber ?? ''}${left > 0 ? ` (${left} EGP still due)` : ' (fully paid)'}. Receipt ${p.receiptNumber}. Wallet balance now ${balance} EGP.`
      const messageAr = `اتدفع ${p.amount} ج.م من محفظة ${name} لفاتورة ${inv?.challanNumber ?? ''}${left > 0 ? ` (فاضل ${left} ج.م)` : ' (اتدفعت كلها)'}. إيصال ${p.receiptNumber}. رصيد المحفظة دلوقتي ${balance} ج.م.`
      return s.guardians.map((g) => ({ userId: g.userId, title: 'Invoice paid from the wallet', titleAr: 'فاتورة اتدفعت من المحفظة', message, messageAr, type: 'WALLET_PAYMENT', relatedId: p.paymentId }))
    })
    await prisma.notification.createMany({ data: rows })
  } catch (err) {
    console.error('[WALLET_NOTIFY_AUTOPAY]', err)
  }
}

// ── top-ups ─────────────────────────────────────────────────────────────────
export type WalletOutcome<T> = ({ ok: true } & T) | { ok: false; status: number; message: string }

async function applyPromo(studentId: string, amount: number, userId: string) {
  try {
    const s = await getWalletSettings()
    const today = cairoToday()
    const promo = (s.promos ?? [])
      .filter((p) => p.active && amount + 0.001 >= p.minAmount && (!p.from || p.from <= today) && (!p.to || p.to >= today))
      .sort((a, b) => b.bonus - a.bonus)[0]
    if (!promo || !(promo.bonus > 0)) return null
    let type = await prisma.discountType.findFirst({ where: { name: 'Top-up bonus', kind: 'PROMO' } })
    if (!type) {
      type = await prisma.discountType.create({
        data: { name: 'Top-up bonus', kind: 'PROMO', valueType: 'FIXED', value: 0, editableValue: true, duration: 'ONE_TIME', autoApply: false, approvalMode: 'STAFF', scopeType: 'ALL', stackable: true, createdById: userId },
      })
    }
    await prisma.discountAssignment.create({
      data: { discountTypeId: type.id, studentId, value: promo.bonus, status: 'ACTIVE', reason: `Top-up bonus: topped up ${amount} EGP (offer ${promo.minAmount}+)`, requestedById: userId, approvedById: userId, approvedAt: new Date() },
    })
    return promo.bonus
  } catch (err) {
    console.error('[WALLET_PROMO]', err)
    return null
  }
}

async function afterTopUp(studentId: string, topUpId: string, amount: number, userId: string, opts: { promo: boolean; preferInvoiceId?: string | null }) {
  const bonus = opts.promo ? await applyPromo(studentId, amount, userId) : null
  const payments = await autoPay(studentId, { userId, preferInvoiceId: opts.preferInvoiceId, exact: !!opts.preferInvoiceId })
  const t = await prisma.walletTopUp.findUnique({ where: { id: topUpId }, select: { topUpNumber: true } })
  await logSystemContact({ studentId, channel: 'SYSTEM', direction: 'IN', reason: 'PAYMENT', summary: `Wallet top-up ${t?.topUpNumber ?? ''}: ${amount} EGP${payments.length ? `, paid ${payments.length} invoice(s) automatically` : ''}. · شحن المحفظة ${t?.topUpNumber ?? ''}: ${amount} جنيه${payments.length ? `، واتدفع منه ${arCount(payments.length, AR_NOUN.invoice)} تلقائي` : ''}.` })
  return { bonus, payments, balance: await walletBalance(studentId) }
}

/** Staff top-up at the branch (cash / transfer): balance at once, then automatic payments. */
export async function staffTopUp(input: { studentId: string; amount: number; method: string; transactionId?: string | null; remarks?: string | null; userId: string }): Promise<WalletOutcome<{ topUpId: string; topUpNumber: string | null; bonus: number | null; payments: Awaited<ReturnType<typeof autoPay>>; balance: number }>> {
  const amount = round2(input.amount)
  if (!(amount > 0)) return { ok: false, status: 400, message: 'The amount must be more than zero' }
  const min = await minimumTopUp(input.studentId)
  if (amount + 0.001 < min) return { ok: false, status: 400, message: `The minimum top-up for this student is ${min} EGP` }
  const student = await prisma.student.findUnique({ where: { id: input.studentId }, select: { id: true } })
  if (!student) return { ok: false, status: 404, message: 'Student not found' }
  const row = await retryTx((tx) => createApprovedTopUp(tx, { studentId: input.studentId, amount, method: input.method, source: 'STAFF', transactionId: input.transactionId, remarks: input.remarks, userId: input.userId }))
  const after = await afterTopUp(input.studentId, row.id, amount, input.userId, { promo: true })
  return { ok: true, topUpId: row.id, topUpNumber: row.topUpNumber, ...after }
}

/** Parent uploaded a transfer receipt: waits for approval. */
export async function requestProofTopUp(input: { studentId: string; amount: number; proofUrl: string; remarks?: string | null; userId: string; invoiceId?: string | null }): Promise<WalletOutcome<{ topUpId: string }>> {
  const amount = round2(input.amount)
  if (!(amount > 0)) return { ok: false, status: 400, message: 'The amount must be more than zero' }
  const min = await minimumTopUp(input.studentId)
  if (amount + 0.001 < min) return { ok: false, status: 400, message: `The minimum top-up is ${min} EGP` }
  const row = await prisma.walletTopUp.create({
    data: { studentId: input.studentId, amount, method: 'Bank Transfer', source: 'PROOF', status: 'PENDING', proofUrl: input.proofUrl, remarks: input.remarks ?? null, createdById: input.userId, invoiceId: input.invoiceId ?? null },
  })
  await notifyApprovers('Wallet top-up to check', `A parent uploaded a transfer receipt for ${amount} EGP`, row.id, { title: 'شحن محفظة محتاج مراجعة', message: `ولي أمر رفع إيصال تحويل بـ ${amount} ج.م` })
  return { ok: true, topUpId: row.id }
}

export async function approveTopUp(topUpId: string, userId: string, opts: { promo?: boolean } = {}): Promise<WalletOutcome<{ topUpNumber: string | null; payments: Awaited<ReturnType<typeof autoPay>>; balance: number }>> {
  const t = await prisma.walletTopUp.findUnique({ where: { id: topUpId } })
  if (!t) return { ok: false, status: 404, message: 'Top-up not found' }
  if (t.status !== 'PENDING') return { ok: false, status: 409, message: 'This top-up was already handled' }
  let number: string | null = null
  try {
    await retryTx(async (tx) => {
      const claimed = await tx.walletTopUp.updateMany({ where: { id: topUpId, status: 'PENDING' }, data: { status: 'APPROVING' } })
      if (claimed.count !== 1) throw new Error('HANDLED')
      for (let attempt = 0; ; attempt++) {
        const { nextTopUpNumber } = await import('./numbers')
        number = await nextTopUpNumber(tx, { resync: attempt > 0 })
        try {
          await tx.walletTopUp.update({ where: { id: topUpId }, data: { status: 'APPROVED', topUpNumber: number, approvedById: userId, approvedAt: new Date() } })
          break
        } catch (err) {
          if (attempt < 4 && isUniqueConflictOn(err, 'topUpNumber')) continue
          throw err
        }
      }
      await tx.walletTransaction.create({ data: { studentId: t.studentId, amount: Number(t.amount), type: 'TOPUP', topUpId, note: `Top-up ${number}`, createdById: userId } })
    })
  } catch (err) {
    if (err instanceof Error && err.message === 'HANDLED') return { ok: false, status: 409, message: 'This top-up was already handled' }
    throw err
  }
  const after = await afterTopUp(t.studentId, topUpId, Number(t.amount), userId, { promo: opts.promo ?? true, preferInvoiceId: t.invoiceId })
  await notifyParents(t.studentId, 'Top-up approved', `Your top-up of ${Number(t.amount)} EGP (${number}) was added to the wallet.`, topUpId, { title: 'الشحن اتقبل', message: `شحن ${Number(t.amount)} ج.م (${number}) اتضاف للمحفظة.` })
  return { ok: true, topUpNumber: number, payments: after.payments, balance: after.balance }
}

export async function rejectTopUp(topUpId: string, userId: string, reason?: string | null): Promise<WalletOutcome<object>> {
  const t = await prisma.walletTopUp.findUnique({ where: { id: topUpId } })
  if (!t) return { ok: false, status: 404, message: 'Top-up not found' }
  if (t.status !== 'PENDING') return { ok: false, status: 409, message: 'This top-up was already handled' }
  const rej = await prisma.walletTopUp.updateMany({ where: { id: topUpId, status: 'PENDING' }, data: { status: 'REJECTED', rejectedReason: reason ?? null, approvedById: userId, approvedAt: new Date() } })
  if (rej.count !== 1) return { ok: false, status: 409, message: 'This top-up was already handled' }
  await notifyParents(t.studentId, 'Top-up not accepted', `Your top-up of ${Number(t.amount)} EGP was not accepted${reason ? `: ${reason}` : ''}.`, topUpId, { title: 'الشحن ماتقبلش', message: `شحن ${Number(t.amount)} ج.م ماتقبلش${reason ? `: ${reason}` : ''}.` })
  return { ok: true }
}

/** Paymob callback for a wallet top-up (kind TOPUP), already verified. */
export async function onlineTopUpPaid(online: { id: string; studentId: string; amount: Prisma.Decimal; fee: Prisma.Decimal; createdById: string }, txnId: string) {
  // S1318: «paid» is claimed in the SAME transaction as the money — a crash between two steps (or Paymob calling twice)
  // can never credit the wallet twice
  const row = await retryTx(async (tx) => {
    const claim = await tx.onlinePayment.updateMany({ where: { id: online.id, status: { not: 'PAID' } }, data: { status: 'PAID', providerTxnId: txnId } })
    if (claim.count !== 1) return null
    const r = await createApprovedTopUp(tx, { studentId: online.studentId, amount: Number(online.amount), fee: Number(online.fee), method: 'Online (Paymob)', source: 'ONLINE', transactionId: txnId, userId: online.createdById })
    await tx.onlinePayment.update({ where: { id: online.id }, data: { topUpId: r.id } })
    return r
  })
  if (!row) return { already: true as const }
  const after = await afterTopUp(online.studentId, row.id, Number(online.amount), online.createdById, { promo: true })
  return { topUpId: row.id, topUpNumber: row.topUpNumber, ...after }
}

// ── sibling transfers ───────────────────────────────────────────────────────
export async function siblingsOf(studentId: string): Promise<string[]> {
  const s = await prisma.student.findUnique({ where: { id: studentId }, select: { guardians: { select: { students: { select: { id: true } } } } } })
  return [...new Set((s?.guardians ?? []).flatMap((g) => g.students.map((x) => x.id)))].filter((id) => id !== studentId)
}

export async function transferBetweenSiblings(input: { fromId: string; toId: string; amount: number; userId: string }): Promise<WalletOutcome<{ payments: Awaited<ReturnType<typeof autoPay>> }>> {
  const amount = round2(input.amount)
  if (!(amount > 0)) return { ok: false, status: 400, message: 'The amount must be more than zero' }
  if (!(await siblingsOf(input.fromId)).includes(input.toId)) return { ok: false, status: 400, message: 'Transfers are only between brothers and sisters (same parent)' }
  try {
    await retryTx(async (tx) => {
      const bal = await walletBalance(input.fromId, tx)
      const pending = await tx.walletWithdrawal.aggregate({ where: { studentId: input.fromId, status: 'PENDING' }, _sum: { amount: true } })
      const free = round2(bal - Number(pending._sum.amount ?? 0))
      if (free + 0.001 < amount) throw new Error(`NOT_ENOUGH:${Math.max(0, free)}`)
      // owner 8/12: the reward part travels with the money and stays «courses only» at the sibling (reward goes first)
      const rewardPart = rewardPartOf(amount, await walletReward(input.fromId, bal, tx))
      await tx.walletTransaction.create({ data: { studentId: input.fromId, amount: -amount, type: 'TRANSFER_OUT', otherStudentId: input.toId, note: 'Transfer to a sibling', createdById: input.userId } })
      if (rewardPart > 0) await tx.walletTransaction.create({ data: { studentId: input.toId, amount: rewardPart, type: 'TRANSFER_IN', otherStudentId: input.fromId, note: `${REWARD_IN_NOTE} (courses only)`, createdById: input.userId } })
      if (amount - rewardPart > 0.001) await tx.walletTransaction.create({ data: { studentId: input.toId, amount: round2(amount - rewardPart), type: 'TRANSFER_IN', otherStudentId: input.fromId, note: 'Transfer from a sibling', createdById: input.userId } })
    })
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('NOT_ENOUGH:')) return { ok: false, status: 400, message: `Not enough in the wallet (${err.message.split(':')[1]} EGP)` }
    throw err
  }
  const payments = await autoPay(input.toId, { userId: input.userId })
  return { ok: true, payments }
}

// ── withdrawals ─────────────────────────────────────────────────────────────
const unusedBonus = (studentId: string) => ({ studentId, status: 'ACTIVE', timesUsed: 0, discountType: { name: 'Top-up bonus', kind: 'PROMO' as const } })
/** S2606 (owner 25/12): the top-up bonus not used yet — it ends when money is withdrawn (shown before the family asks). */
export async function bonusAtRisk(studentId: string): Promise<number> {
  return round2(Number((await prisma.discountAssignment.aggregate({ where: unusedBonus(studentId), _sum: { value: true } }))._sum.value ?? 0))
}

export async function requestWithdrawal(input: { studentId: string; amount: number; payoutMethod: string; reason?: string | null; via: 'PARENT' | 'STAFF'; userId: string }): Promise<WalletOutcome<{ withdrawalId: string; fee: number }>> {
  const amount = round2(input.amount)
  if (!(amount > 0)) return { ok: false, status: 400, message: 'The amount must be more than zero' }
  if (!(await withdrawalAllowed(input.studentId))) return { ok: false, status: 403, message: 'Withdrawing from the wallet is not allowed for this student (wallet rules)' }
  const fee = withdrawFee(amount, input.payoutMethod, await getWalletSettings())
  // S20 (28/11): two requests sent at the same moment are checked one after the other (the wallet rows are locked
  // while the balance and the waiting requests are read), so together they can never ask for more than the wallet has.
  const made = await retryTx(async (tx) => {
    const bal = await walletBalance(input.studentId, tx)
    const pending = await tx.walletWithdrawal.aggregate({ where: { studentId: input.studentId, status: 'PENDING' }, _sum: { amount: true } })
    // owner 8/12: a referral reward is for courses only — it is never paid back as cash
    const free = withdrawable(bal, Number(pending._sum.amount ?? 0), await walletReward(input.studentId, bal, tx))
    if (amount > free + 0.001) return { free }
    return { row: await tx.walletWithdrawal.create({
      data: { studentId: input.studentId, amount, fee, payoutMethod: input.payoutMethod, reason: input.reason ?? null, requestedVia: input.via, requestedById: input.userId },
    }) }
  })
  if (!('row' in made) || !made.row) return { ok: false, status: 400, message: `The most that can be withdrawn is ${made.free} EGP (a referral reward is for courses only) · أقصى سحب ${made.free} ج.م (مكافأة الإحالة للكورسات بس)` }
  const row = made.row
  await notifyApprovers('Wallet withdrawal request', `${amount} EGP to be paid back by ${input.payoutMethod} (fee ${fee})`, row.id, { title: 'طلب سحب من المحفظة', message: `${amount} ج.م ترجع بـ ${input.payoutMethod} (رسوم ${fee})` })
  return { ok: true, withdrawalId: row.id, fee }
}

export async function decideWithdrawal(id: string, userId: string, approve: boolean, reason?: string | null, role?: string): Promise<WalletOutcome<{ withdrawalNumber: string | null }>> {
  const w = await prisma.walletWithdrawal.findUnique({ where: { id } })
  if (!w) return { ok: false, status: 404, message: 'Request not found' }
  if (w.status !== 'PENDING') return { ok: false, status: 409, message: 'This request was already handled' }
  // S1313 (owner 18/12): money leaving the wallet needs two people, like transfers between accounts — the one who asked
  // never approves his own request (Super Admin excepted); refusing it is fine
  if (approve && w.requestedById === userId && role !== 'SUPER_ADMIN') return { ok: false, status: 403, message: 'Another person must approve a withdrawal you asked for · لازم حد تاني يوافق على سحب إنت اللي طلبته' }
  if (!approve) {
    const rej = await prisma.walletWithdrawal.updateMany({ where: { id: id, status: 'PENDING' }, data: { status: 'REJECTED', rejectedReason: reason ?? null, approvedById: userId, approvedAt: new Date() } })
    if (rej.count !== 1) return { ok: false, status: 409, message: 'This request was already handled' }
    await notifyParents(w.studentId, 'Withdrawal not approved', reason ?? '', id, { title: 'السحب ماتوافقش عليه', message: reason ?? '' })
    return { ok: true, withdrawalNumber: null }
  }
  let number: string | null = null
  let bonusEnded = 0
  try {
    await retryTx(async (tx) => {
      const bal = await walletBalance(w.studentId, tx)
      // owner 8/12: the reward part never leaves as cash (also for requests made before this rule)
      const cash = withdrawable(bal, 0, await walletReward(w.studentId, bal, tx))
      if (cash + 0.001 < Number(w.amount)) throw new Error(`NOT_ENOUGH:${cash}`)
      for (let attempt = 0; ; attempt++) {
        number = await nextWithdrawalNumber(tx, { resync: attempt > 0 })
        try {
          const upd = await tx.walletWithdrawal.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED', withdrawalNumber: number, approvedById: userId, approvedAt: new Date() } })
          if (upd.count !== 1) throw new Error('HANDLED')
          break
        } catch (err) {
          if (attempt < 4 && isUniqueConflictOn(err, 'withdrawalNumber')) continue
          throw err
        }
      }
      await tx.walletTransaction.create({ data: { studentId: w.studentId, amount: -Number(w.amount), type: 'WITHDRAW', withdrawalId: id, note: `Withdrawal ${number} (${w.payoutMethod}, fee ${Number(w.fee)})`, createdById: userId } })
      // S2606: the bonus was for keeping the money here
      bonusEnded = (await tx.discountAssignment.updateMany({ where: unusedBonus(w.studentId), data: { status: 'ENDED', endedAt: new Date(), endedById: userId } })).count
    })
  } catch (err) {
    if (err instanceof Error && err.message === 'HANDLED') return { ok: false, status: 409, message: 'This request was already handled' }
    if (err instanceof Error && err.message.startsWith('NOT_ENOUGH:')) return { ok: false, status: 409, message: `The wallet no longer has that much (${err.message.split(':')[1]} EGP)` }
    throw err
  }
  await notifyParents(w.studentId, 'Withdrawal approved', `${Number(w.amount) - Number(w.fee)} EGP will be paid back by ${w.payoutMethod} (${number}).${bonusEnded ? ' The top-up bonus not used yet has ended.' : ''}`, id, { title: 'السحب اتوافق عليه', message: `${Number(w.amount) - Number(w.fee)} ج.م هترجع بـ ${w.payoutMethod} (${number}).${bonusEnded ? ' ومكافأة الشحن اللي لسه ما اتستخدمتش انتهت.' : ''}` })
  return { ok: true, withdrawalNumber: number }
}

// ── prepaid total (accounts) ────────────────────────────────────────────────
export async function prepaidTotal(campusId?: string | null, studentIds?: string[] | null): Promise<number> {
  const agg = await prisma.walletTransaction.aggregate({
    where: studentIds
      ? { studentId: { in: studentIds } }
      : campusId ? { studentId: { in: (await prisma.student.findMany({ where: { campusId }, select: { id: true } })).map((s) => s.id) } } : {},
    _sum: { amount: true },
  })
  return round2(Number(agg._sum.amount ?? 0))
}

// ── notifications (never break the main action) ─────────────────────────────
const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY'] as const
async function notifyApprovers(title: string, message: string, relatedId: string, ar?: { title: string; message: string }) {
  try {
    const roles = STAFF_ROLES.filter((r) => checkPermission(r, 'wallet', 'approve'))
    const users = await prisma.user.findMany({ where: { role: { in: [...roles] }, isActive: true }, select: { id: true } })
    if (users.length) await prisma.notification.createMany({ data: users.map((u) => ({ userId: u.id, title, message, titleAr: ar?.title ?? null, messageAr: ar?.message ?? null, type: 'WALLET', relatedId })) })
  } catch (err) {
    console.error('[WALLET_NOTIFY]', err)
  }
}
export async function notifyParents(studentId: string, title: string, message: string, relatedId: string, ar?: { title: string; message: string }) {
  try {
    if (await (await import('@/lib/students/stop')).isDeceased(studentId)) return // S2665
    const s = await prisma.student.findUnique({ where: { id: studentId }, select: { guardians: { select: { userId: true } } } })
    const rows = (s?.guardians ?? []).map((g) => ({ userId: g.userId, title, message, titleAr: ar?.title ?? null, messageAr: ar?.message ?? null, type: 'WALLET', relatedId }))
    if (rows.length) await prisma.notification.createMany({ data: rows })
  } catch (err) {
    console.error('[WALLET_NOTIFY_PARENT]', err)
  }
}

// ── low-balance alerts (daily cron) ─────────────────────────────────────────
/**
 * For monthly groups whose current month ends within `lowBalanceDays`: parents of
 * students whose wallet is below next month's price get one portal notification
 * per month (deduplicated by type + relatedId) and a contact-log line.
 */
export async function lowBalanceAlerts(): Promise<{ checked: number; alerted: number }> {
  const { isEventOn } = await import('@/lib/notifications/events')
  if (!(await isEventOn('LOW_BALANCE'))) return { checked: 0, alerted: 0 }
  const s = await getWalletSettings()
  const days = Math.max(0, s.lowBalanceDays ?? 3)
  const { estimateGroupEndsMany } = await import('@/lib/groups/end-estimates')
  const groups = await prisma.classSection.findMany({
    where: { status: 'ACTIVE', isActive: true, familyBilled: true /* ش1 16/12 */, level: { pricingType: 'MONTHLY' } },
    select: {
      id: true, status: true, completedAt: true, currentCycleNumber: true, currentCycleStartDate: true, startDate: true, scheduleSlots: true, className: true, sectionName: true,
      campusId: true, priceOverride: true, unnamedHeadcount: true,
      level: { select: { id: true, numberOfSessions: true, numberOfMonths: true, pricingType: true, monthlyPrice: true, fullLevelPrice: true } },
      enrollments: { where: { status: 'ACTIVE' }, select: { studentId: true } },
    },
  })
  const limit = cairoToday(new Date(Date.now() + days * 86_400_000))
  let checked = 0
  let alerted = 0
  const allEnds = await estimateGroupEndsMany(groups.filter((g) => g.level && g.startDate))
  for (const g of groups) {
    if (!g.level || !g.startDate) continue
    const ends = allEnds.get(g.id)!
    if (!ends.cycleEnd || ends.cycleEnd > limit) continue
    if (g.unnamedHeadcount !== null) continue // a class without names has no family wallets
    const groupPrice = await cyclePrice(g.level, g.campusId, g.priceOverride)
    const { monthPriceFor } = await import('@/lib/family-packages/engine')
    for (const e of g.enrollments) {
      const price = await monthPriceFor(e.studentId, g.id, groupPrice)
      if (!(price > 0)) continue
      checked++
      const balance = await walletBalance(e.studentId)
      if (balance + 0.001 >= price) continue
      const key = `${g.id}:${e.studentId}`
      if (await prisma.notification.findFirst({ where: { type: 'LOW_BALANCE', relatedId: key }, select: { id: true } })) continue
      const stu = await prisma.student.findUnique({ where: { id: e.studentId }, select: { firstName: true, guardians: { select: { id: true, userId: true } } } })
      if (!stu?.guardians.length) continue
      const label = `${g.className} ${g.sectionName}`.trim()
      const msg = `${stu.firstName}'s wallet has ${balance} EGP; next month in ${label} is about ${price} EGP. Please top up before ${ends.cycleEnd}.`
      const msgAr = `محفظة ${stu.firstName} فيها ${balance} ج.م، والشهر الجاي في ${label} حوالي ${price} ج.م. اشحن قبل ${ends.cycleEnd}.`
      try {
        await prisma.notification.createMany({ data: stu.guardians.map((gd) => ({ userId: gd.userId, title: 'Wallet balance is low', titleAr: 'رصيد المحفظة قليل', message: msg, messageAr: msgAr, type: 'LOW_BALANCE', relatedId: key })) })
      } catch (err) {
        console.error('[LOW_BALANCE_NOTIFY]', err)
      }
      await logSystemContact({ studentId: e.studentId, guardianId: stu.guardians[0].id, channel: 'SYSTEM', reason: 'PAYMENT', summary: `Low wallet balance alert sent in the parent portal (${balance} EGP, next month ${price} EGP). · اتبعت تنبيه «رصيد المحفظة قليل» في بوابة ولي الأمر (الرصيد ${balance} جنيه، الشهر الجاي ${price} جنيه).` })
      alerted++
    }
  }
  return { checked, alerted }
}
