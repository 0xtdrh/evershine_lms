/**
 * Group progress sync.
 *
 * IMPORTANT — this no longer closes cycles automatically. It used to
 * (auto-advance the month/level once enough sessions were marked), but that
 * removed staff from a decision that needs a human: exactly who is
 * continuing into the next month/level. That decision now happens through
 * the manual "advance cycle" endpoint (see advance-group-cycle.ts), which
 * only becomes available once this function reports isLastSessionOfCycle.
 *
 * Called lazily (currently: whenever a group's detail is opened). Only
 * READS attendance records to count sessions — never touches the
 * attendance-marking code path.
 *
 * What it does, in order:
 * 1. Counts how many distinct session dates have happened in the group's
 *    current cycle (since currentCycleStartDate, falling back to startDate
 *    for a group's very first cycle).
 * 2. sessionsPerCycle = level.numberOfSessions / level.numberOfMonths
 *    (sessions expected in one "month" of this level).
 * 3. At the 50% checkpoint: flags (does NOT withdraw) any ACTIVE student
 *    without a paid invoice for this cycle — sets withdrawalReason to a
 *    warning marker while leaving status ACTIVE, so it shows as a visible
 *    alert without removing anyone from the group.
 * 4. Reports whether the next session marked would be the last one of this
 *    cycle, so the UI knows when to offer the manual advance button.
 */

import { prisma } from '@/lib/prisma'
import { sessionsPerCycle as cycleSessionCount } from '@/lib/groups/cycle-rules'
import { createWithInvoiceNumber } from '@/lib/fees/challan-number'
import { invoiceDueDate, paymentAccountsSnapshot } from '@/lib/fees/payment-settings'
import { computeForInvoice, recordInvoiceDiscounts } from '@/lib/discounts/engine'
import { resolveCycleStart } from './cycle-start'
import { ensureRenewalRequests } from './renewal'

export interface SyncResult {
  checkedSessionsInCycle: number
  sessionsPerCycle: number
  flaggedForNonPayment: string[] // student names
  isLastSessionOfCycle: boolean
}

async function isPaidEnough(
  studentId: string,
  classSectionId: string,
  cycleNumber: number | null,
  partialCounts: boolean
): Promise<boolean> {
  // phase 3 (4/12): never judge the payment by a cancelled invoice (an expired booking, «didn't pay to join»); newest first
  const invoice = await prisma.feeInvoice.findFirst({
    where: { studentId, classSectionId, cycleNumber, status: { not: 'CANCELLED' } },
    orderBy: { createdAt: 'desc' },
  })
  if (!invoice) {
    // ش1 (16/12): the body pays / free → there is no family invoice and nothing is overdue
    const g = await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { familyBilled: true } })
    return g?.familyBilled === false
  }
  // schools part هـ: the family pays the partner body — never flagged «unpaid» by us
  if (invoice.paidAtPartner) return true
  // hunt 18/12: money given back does not count (a refunded invoice keeps status PAID)
  const net = Number(invoice.paidAmount) - Number(invoice.refundedAmount ?? 0)
  // a month that costs nothing (a full discount, a package paid in advance, a free seat) is paid
  if (Number(invoice.totalAmount) <= 0) return true
  if (partialCounts) return net > 0
  return invoice.status === 'PAID' && net + 0.005 >= Number(invoice.totalAmount)
}

export async function createCycleInvoice(params: {
  studentId: string
  classSectionId: string
  levelId: string
  cycleNumber: number | null
  amount: number
  academicYearName: string
  issuedBy: string
  label: string
  /** S2506: sessions it covers when the student joined in the middle; null = the whole cycle */
  sessionsBilled?: number | null
}): Promise<string | null> {
  if (await (await import('@/lib/students/stop')).isDeceased(params.studentId)) return null // S2665: no new invoice, silently
  // ش1 (owner 16/12): a group whose programme the body pays for (or a free one) never bills the families
  const billed = await prisma.classSection.findUnique({ where: { id: params.classSectionId }, select: { familyBilled: true, payTo: true } })
  if (billed?.familyBilled === false) return null
  // schools part هـ (17/12): the families pay the body — the invoice is for the record only
  const atPartner = billed?.payTo === 'SCHOOL'
  // Due N days after issue (Settings > Payments; was "due today", which made
  // every new invoice overdue at once). Payment instructions = current accounts.
  const [dueDate, bankAccounts] = await Promise.all([invoiceDueDate(), paymentAccountsSnapshot()])
  const invoiceId = await prisma.$transaction(async (tx) => {
    // Discounts (lib/discounts/engine.ts): assignments + automatic types.
    const discounts = await computeForInvoice(tx, params.studentId, params.classSectionId, params.amount)
    const totalAmount = Math.round((params.amount - discounts.total) * 100) / 100
    const invoice = await createWithInvoiceNumber(
      (challanNumber) =>
        tx.feeInvoice.create({
          data: {
            challanNumber,
            studentId: params.studentId,
            month: params.label,
            academicYear: params.academicYearName,
            dueDate,
            subtotal: params.amount,
            discount: discounts.total,
            totalAmount,
            // A 100% discount leaves nothing to pay.
            status: totalAmount <= 0 ? 'PAID' : 'ISSUED',
            bankAccounts,
            issuedBy: params.issuedBy,
            classSectionId: params.classSectionId,
            levelId: params.levelId,
            cycleNumber: params.cycleNumber,
            sessionsBilled: params.sessionsBilled ?? null,
            ...(atPartner && { paidAtPartner: true }),
          },
        }),
      tx
    )
    await recordInvoiceDiscounts(tx, invoice.id, params.studentId, discounts, params.issuedBy)
    return invoice.id
  })
  // Phase C: tell the parents (before the wallet pays it, so the order of notifications makes sense).
  const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { challanNumber: true, totalAmount: true, status: true } })
  if (inv && inv.status !== 'PAID') {
    const { notifyFamilies } = await import('@/lib/notifications/events')
    await notifyFamilies([params.studentId], 'INVOICE_NEW', () => (atPartner
      ? {
          title: 'New invoice (paid at the school)',
          titleAr: 'فاتورة جديدة (بتتدفع في المدرسة)',
          message: `Invoice ${inv.challanNumber}: ${params.label} — ${Number(inv.totalAmount)} EGP. Pay it at the school as usual; it is marked paid here once the school notes it.`,
          messageAr: `فاتورة ${inv.challanNumber}: ${params.label} — ${Number(inv.totalAmount)} ج.م. ادفعها في المدرسة زي العادة، وهتتعلّم «اتدفعت» هنا أول ما المدرسة تسجّلها.`,
          relatedId: invoiceId,
        }
      : {
          title: 'New invoice',
          titleAr: 'فاتورة جديدة',
          message: `Invoice ${inv.challanNumber}: ${params.label} — ${Number(inv.totalAmount)} EGP. If the wallet has enough balance it is paid automatically.`,
          messageAr: `فاتورة ${inv.challanNumber}: ${params.label} — ${Number(inv.totalAmount)} ج.م. لو رصيد المحفظة يكفي بتتدفع لوحدها.`,
          relatedId: invoiceId,
        }))
  }
  // FIN-2: the extra fees / platform fee that are due go on their own invoice (instructor % pay stays on the price).
  const { chargeDueFees, getFeesSettings } = await import('@/lib/fees-extra/engine')
  const feesInvoiceId = await chargeDueFees(params.studentId, params.classSectionId, { issuedBy: params.issuedBy, academicYear: params.academicYearName })
  if (atPartner) return invoiceId // the school collects: no instalment reminders, the wallet never pays it (autoPay skips such invoices too)
  // Batch B (owner 5/12): a group that allows instalments gets the parts schedule (company / level / group plan). Never throws.
  await (await import('@/lib/installments/engine')).ensureSchedule(invoiceId)
  // Phase B (wallet-first): pay the new invoice(s) from the wallet straight away (fees or monthly price first: setting).
  const { autoPay } = await import('@/lib/wallet/engine')
  const payFirst = (await getFeesSettings()).payFirst
  await autoPay(params.studentId, { userId: params.issuedBy, preferInvoiceId: payFirst === 'FEES' && feesInvoiceId ? feesInvoiceId : invoiceId })
  return invoiceId
}

export async function syncGroupProgress(classSectionId: string, _actingUserId: string): Promise<SyncResult> {
  const group = await prisma.classSection.findUnique({
    where: { id: classSectionId },
    include: {
      level: true,
      enrollments: { where: { status: 'ACTIVE' }, include: { student: { select: { id: true, firstName: true, lastName: true } } } },
    },
  })

  const empty: SyncResult = { checkedSessionsInCycle: 0, sessionsPerCycle: 0, flaggedForNonPayment: [], isLastSessionOfCycle: false }
  if (!group || !group.level || group.status === 'COMPLETED') return empty

  const cycleStart = await resolveCycleStart(classSectionId, group.currentCycleStartDate, group.startDate)
  if (!cycleStart) return empty

  // First real session ever recorded for a group that hadn't "started" yet
  // (advance-cycle leaves startDate/expectedEndDate unset on purpose) — now
  // it has a real date, so make that official instead of leaving it blank
  // forever.
  // (expectedEndDate is no longer written: end dates are estimated live —
  // lib/groups/end-estimates.ts.)
  if (!group.startDate && !group.currentCycleStartDate) {
    await prisma.classSection.update({
      where: { id: classSectionId },
      data: { startDate: cycleStart, currentCycleStartDate: cycleStart },
    })
  }

  const records = await prisma.enrollmentAttendanceRecord.findMany({
    where: { studentEnrollment: { classSectionId }, attendanceDate: { gte: cycleStart } },
    select: { attendanceDate: true },
    distinct: ['attendanceDate'],
  })
  const logged = await prisma.groupSessionLog.findMany({ where: { classSectionId, status: 'HELD', sessionDate: { gte: cycleStart } }, select: { sessionDate: true } })
  const sessionsSoFar = new Set([...records.map((r) => r.attendanceDate.toISOString().slice(0, 10)), ...logged.map((l) => l.sessionDate.toISOString().slice(0, 10))]).size
  const sessionsPerCycle = cycleSessionCount(group.level, group.cycleSessions)
  const checkpoint50 = sessionsPerCycle * 0.5

  const flaggedNames: string[] = []

  // ── 50% checkpoint: FLAG (not withdraw) anyone still unpaid; clear the
  // flag automatically for anyone who has since caught up on payment ──────
  if (sessionsSoFar >= checkpoint50) {
    for (const e of group.enrollments) {
      const paid = (await isPaidEnough(e.studentId, classSectionId, group.currentCycleNumber, group.partialPaymentCounts))
        && !(await (await import('@/lib/fees-extra/engine')).feeConsequences(e.studentId)).has('COUNT_WARNING') // FIN-2
      if (!paid && e.withdrawalReason !== 'PAYMENT_OVERDUE_WARNING') {
        await prisma.studentEnrollment.update({
          where: { id: e.id },
          data: { withdrawalReason: 'PAYMENT_OVERDUE_WARNING' }, // status stays ACTIVE — this is a warning, not a removal
        })
        flaggedNames.push(`${e.student.firstName} ${e.student.lastName}`)
      } else if (paid && e.withdrawalReason === 'PAYMENT_OVERDUE_WARNING') {
        await prisma.studentEnrollment.update({ where: { id: e.id }, data: { withdrawalReason: null } })
      }
    }
  }

  // a02 M3: a One-to-One with too many no-shows gives up its fixed time
  if (group.kind === 'ONE_TO_ONE') {
    try { await (await import('@/lib/one-to-one/sessions')).releaseAfterNoShows(classSectionId) } catch (err) { console.error('[ONE_TO_ONE_RELEASE]', err) }
  }

  // Phase A: close to the last session → ask parents "continuing next month?".
  await ensureRenewalRequests(classSectionId)

  return {
    checkedSessionsInCycle: sessionsSoFar,
    sessionsPerCycle,
    flaggedForNonPayment: flaggedNames,
    isLastSessionOfCycle: sessionsSoFar >= sessionsPerCycle,
  }
}
