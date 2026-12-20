/**
 * S661 (owner 9/12, parent piece 4): two days before an invoice is due, the family is told EXACTLY what is missing —
 * «850 EGP, the wallet has 200, 650 left» — and the tap opens the pay sheet for that invoice (/dashboard/fees?pay=<id>).
 * Instalment invoices have their own reminder (lib/installments) and are left out here. Once per invoice: a
 * notification INVOICE_DUE_SOON with relatedId = the invoice already sent = skip (no new column).
 * Pure text: dueSoonText (tests/due-reminders.test.ts).
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { notifyFamilies } from '@/lib/notifications/events'
import { walletBalance } from '@/lib/refunds/engine'

const OPEN = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']
export const DUE_SOON_DAYS = 2

const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** Pure: the reminder sentence (Arabic + English) from the invoice rest and the wallet balance. */
export function dueSoonText(firstName: string, left: number, balance: number, girl = false) {
  const inWallet = Math.max(0, Math.round(balance * 100) / 100)
  const missing = Math.max(0, Math.round((left - inWallet) * 100) / 100)
  if (missing <= 0) {
    return {
      title: `${firstName}'s invoice is due in ${DUE_SOON_DAYS} days`, titleAr: `فاتورة ${firstName} معادها بعد يومين`,
      message: `${n(left)} EGP. The wallet has enough — pay from it in one tap.`,
      messageAr: `${n(left)} ج.م. المحفظة فيها كفاية — ادفع منها بضغطة.`,
    }
  }
  return {
    title: `${firstName}'s invoice is due in ${DUE_SOON_DAYS} days`, titleAr: `فاتورة ${firstName} معادها بعد يومين`,
    message: inWallet > 0 ? `${n(left)} EGP. The wallet has ${n(inWallet)}, ${n(missing)} left to pay.` : `${n(left)} EGP left to pay.`,
    messageAr: inWallet > 0 ? `${n(left)} ج.م. المحفظة فيها ${n(inWallet)}، باقي ${n(missing)} ج.م.` : `باقي ${n(left)} ج.م ${girl ? 'عليها' : 'عليه'}.`,
  }
}

function plusDays(ymd: string, d: number) {
  const t = new Date(`${ymd}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10)
}

/** Daily: open, non-instalment invoices due in exactly DUE_SOON_DAYS days (Cairo), once each. */
export async function invoiceDueRemindersJob() {
  const day = plusDays(cairoToday(), DUE_SOON_DAYS)
  const from = new Date(`${day}T00:00:00Z`), to = new Date(`${plusDays(day, 1)}T00:00:00Z`)
  const open = await prisma.feeInvoice.findMany({
    where: { status: { in: OPEN as never[] }, dueDate: { gte: from, lt: to }, refundedAmount: 0, paidAtPartner: false } as never,
    select: { id: true, studentId: true, totalAmount: true, paidAmount: true },
    take: 3000,
  })
  // final test NB09 (14/12): left out only when the invoice really HAS parts — a group that allows instalments may have an
  // invoice without any (allowed later), and it got no reminder at all
  const inParts = new Set((await prisma.invoiceInstallment.findMany({ where: { invoiceId: { in: open.map((i) => i.id) } }, select: { invoiceId: true }, distinct: ['invoiceId'] })).map((p) => p.invoiceId))
  const invs = open.filter((i) => !inParts.has(i.id))
  if (!invs.length) return { checked: 0, sent: 0 }
  const done = new Set((await prisma.notification.findMany({ where: { type: 'INVOICE_DUE_SOON', relatedId: { in: invs.map((i) => i.id) } }, select: { relatedId: true }, distinct: ['relatedId'] })).map((r) => r.relatedId))
  // S963: a fee that closes the lessons has its own warning (3 days / 1 day before) — never two messages for one invoice
  const { lockCard, lockInvoiceIds } = await import('@/lib/fees-extra/lock')
  const lockIds = await lockInvoiceIds(invs.map((i) => i.id))
  let sent = 0
  for (const inv of invs) {
    if (done.has(inv.id)) continue
    if (lockIds.has(inv.id) && (await lockCard(inv.studentId, false))) continue
    const left = Number(inv.totalAmount) - Number(inv.paidAmount)
    if (!(left > 0.001)) continue
    const balance = await walletBalance(inv.studentId)
    sent += await notifyFamilies([inv.studentId], 'INVOICE_DUE_SOON', (k) => ({ ...dueSoonText(k.firstName, left, balance, k.gender === 'FEMALE'), relatedId: inv.id }))
  }
  return { checked: invs.length, sent }
}
