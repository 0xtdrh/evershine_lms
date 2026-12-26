/**
 * Safe invoice updates when recording a payment.
 *
 * WHY: every payment endpoint reads the invoice, checks the remaining balance,
 * then writes. Two payments recorded at the same moment could both pass the
 * check (over-payment) or overwrite each other (a lost payment). The update is
 * now conditional on paidAmount still being the value that was checked; if
 * someone else changed the invoice in between, the whole transaction is rolled
 * back and the user is asked to try again.
 */

import type { Prisma } from '@prisma/client'
import { syncGroupProgress } from '@/lib/groups/sync-progress'

export class InvoiceChangedError extends Error {
  constructor() {
    super('This invoice was just updated by someone else. Refresh the page and try again. · الفاتورة دي اتغيرت دلوقتي، حدّث الصفحة وجرّب تاني')
    this.name = 'InvoiceChangedError'
  }
}

/**
 * Security night 25/12: every action that changes the money of an invoice (payment cancelled, refund, edit, cancel, delete,
 * discount) takes this row FIRST in its transaction, so two of them on the same invoice wait for each other and the
 * second one reads what the first one saved. Before: a refund and «cancel the payment» approved at the same moment gave
 * the money back twice, and an invoice edited during a payment ended «paid 100 of 40».
 */
export async function lockInvoice(tx: Prisma.TransactionClient, invoiceId: string) {
  await tx.$queryRaw`SELECT id FROM FeeInvoice WHERE id = ${invoiceId} FOR UPDATE`
}

/** Lock + check: throws InvoiceChangedError when the money or the status is not what the caller read before. */
export async function lockUnchangedInvoice(
  tx: Prisma.TransactionClient,
  seen: { id: string; paidAmount: Prisma.Decimal | number; totalAmount: Prisma.Decimal | number; status: string }
) {
  await lockInvoice(tx, seen.id)
  const now = await tx.feeInvoice.findUnique({ where: { id: seen.id }, select: { paidAmount: true, totalAmount: true, status: true } })
  if (!now || Number(now.paidAmount) !== Number(seen.paidAmount) || Number(now.totalAmount) !== Number(seen.totalAmount) || now.status !== seen.status) throw new InvoiceChangedError()
}

export async function updateInvoiceIfUnchanged(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  paidAmountWhenChecked: Prisma.Decimal | number,
  data: Prisma.FeeInvoiceUpdateManyMutationInput,
  /** what else must still be true (e.g. the same total, not cancelled) */
  still: Prisma.FeeInvoiceWhereInput = {}
) {
  const result = await tx.feeInvoice.updateMany({
    where: { ...still, id: invoiceId, paidAmount: paidAmountWhenChecked },
    data,
  })
  if (result.count !== 1) throw new InvoiceChangedError()
}

/**
 * After a payment, re-run the group check so a "payment overdue" warning is
 * cleared right away (it used to stay until the group was opened). Never
 * allowed to break the payment.
 */
export async function refreshGroupAfterPayment(classSectionId: string | null | undefined, userId: string) {
  if (!classSectionId) return
  try {
    await syncGroupProgress(classSectionId, userId)
  } catch (err) {
    console.error('[PAYMENT_SYNC_PROGRESS]', err)
  }
  // six phases E: a student waiting to pay joins the group once paid enough
  try {
    await (await import('@/lib/groups/entry')).releaseAwaiting(classSectionId)
  } catch (err) {
    console.error('[PAYMENT_RELEASE_AWAITING]', err)
  }
}

/** Runs a payment transaction; returns the InvoiceChangedError instead of throwing it. */
export async function catchInvoiceChanged<T>(fn: () => Promise<T>): Promise<T | InvoiceChangedError> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof InvoiceChangedError) return err
    throw err
  }
}
