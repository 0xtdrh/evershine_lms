/**
 * S663 (owner 9/12): POST /api/guardian-portal/invoices/[id]/pay-from-wallet — the parent pays one open invoice of his
 * own child from the child's wallet (e.g. refund money waiting there; normal top-ups already pay by themselves).
 * Same path as staff: payFromWallet → recordPayment (instalment rules, receipt, wallet debit in one transaction).
 * Money area (X13) only; money waiting for a withdrawal the parent asked for is never spent.
 */
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { createdResponse, errors } from '@/lib/api-response'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { paymentErrorResponse } from '@/lib/fees/record-payment'
import { payFromWallet, walletBalance } from '@/lib/refunds/engine'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

async function POST_(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return errors.forbidden()
  const limited = await rateLimit(`wallet-pay:user:${session.user.id}`, 10, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const { id } = await params
  const inv = await prisma.feeInvoice.findUnique({ where: { id }, select: { studentId: true, status: true, totalAmount: true, paidAmount: true } })
  if (!inv) return errors.notFound('Invoice')
  const children = await getChildrenForGuardianUser(session.user.id, 'MONEY')
  if (!children.some((c) => c.id === inv.studentId)) return errors.forbidden()
  if (!['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(inv.status)) return errors.badRequest('This invoice is not open · الفاتورة دي مش مفتوحة')
  const pendingOut = Number((await prisma.walletWithdrawal.aggregate({ where: { studentId: inv.studentId, status: 'PENDING' }, _sum: { amount: true } }))._sum.amount ?? 0)
  const balance = await walletBalance(inv.studentId)
  const usable = Math.round((balance - pendingOut) * 100) / 100
  const remaining = Math.round((Number(inv.totalAmount) - Number(inv.paidAmount)) * 100) / 100
  if (!(usable > 0)) return errors.badRequest('The wallet is empty · المحفظة فاضية')
  const r = await payFromWallet(id, session.user.id, Math.min(usable, remaining), { remarks: 'Paid from the wallet by the parent' })
  if ('code' in r) return paymentErrorResponse(r)
  return createdResponse({ id: r.payment.id, receiptNumber: r.receiptNumber, amount: r.amount, newStatus: r.invoiceStatus }, `Paid ${r.amount} EGP from the wallet`)
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withOnce(withMonthLock(POST_), async ({ user, params }) => {
  if (!['PARENT', 'GUARDIAN'].includes(user.role)) return false
  const inv = await prisma.feeInvoice.findUnique({ where: { id: params.id }, select: { studentId: true } })
  return !!inv && (await getChildrenForGuardianUser(user.id, 'MONEY')).some((c) => c.id === inv.studentId)
})
