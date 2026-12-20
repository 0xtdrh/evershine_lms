/**
 * S1393 (owner 20/12): a receipt is waiting but its invoice was paid another way (or cancelled).
 * TWICE — the family really paid again: the amount goes to the child's wallet with its receipt (and pays the next invoice).
 * SAME  — it is the receipt of the payment already recorded: closed, no money moves.
 * The receipt is claimed in the same transaction as the top-up row, so two presses never add the money twice.
 */
import { prisma } from '@/lib/prisma'
import { approveTopUp } from '@/lib/wallet/engine'
import { PROOF_METHOD } from './payment-settings'

type Outcome = { ok: true; topUpNumber: string | null; balance: number | null } | { ok: false; status: number; message: string }
const HANDLED = { ok: false as const, status: 409, message: 'This receipt was already handled · الإيصال ده اتراجع خلاص' }

export async function answerDoubleProof(inv: { id: string; studentId: string; challanNumber: string; proofUrl: string | null }, answer: 'TWICE' | 'SAME', amount: number, userId: string): Promise<Outcome> {
  const topUpId = await prisma.$transaction(async (tx) => {
    const done = await tx.feeInvoice.updateMany({
      where: { id: inv.id, proofStatus: 'PENDING', status: { in: ['PAID', 'CANCELLED'] }, proofUrl: inv.proofUrl },
      data: { proofStatus: 'APPROVED', proofDeclaredAmount: null },
    })
    if (done.count !== 1) return null
    await tx.auditLog.create({ data: { userId, action: 'UPDATE', entityType: 'FeeInvoice', entityId: inv.id, changes: { proofStatus: 'APPROVED', paidTwice: answer === 'TWICE', ...(answer === 'TWICE' ? { toWallet: amount } : {}) } } })
    if (answer === 'SAME') return ''
    const row = await tx.walletTopUp.create({
      data: { studentId: inv.studentId, amount, method: PROOF_METHOD, source: 'PROOF', status: 'PENDING', proofUrl: inv.proofUrl, remarks: `Paid twice: ${inv.challanNumber} · اتدفعت مرتين: ${inv.challanNumber}`, createdById: userId },
      select: { id: true },
    })
    return row.id
  })
  if (topUpId === null) return HANDLED
  if (!topUpId) return { ok: true, topUpNumber: null, balance: null }
  // if this step stops (a closed month…) the top-up stays in the wallet's «receipts to check»: the money is never lost
  const r = await approveTopUp(topUpId, userId, { promo: false })
  return r.ok ? { ok: true, topUpNumber: r.topUpNumber, balance: r.balance } : { ok: false, status: (r as { status: number }).status, message: (r as { message: string }).message }
}
