/** GET /api/student-portal/wallet — the signed-in student's wallet, only if the parent allows it (phase B), plus whether the invoices show (owner 7/12). */

import { prisma } from '@/lib/prisma'
import { studentMoneyView } from '@/lib/family/student-money'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { walletBalance } from '@/lib/wallet/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (session.user.role !== 'STUDENT') return errors.forbidden()
  // owner 7/12: one rule (lib/family/student-money.ts) — no family account = always shown
  const view = await studentMoneyView(session.user.id)
  if (!view) return errors.notFound('Student')
  const s = { id: view.studentId }
  if (!view.wallet) return successResponse({ hidden: true, invoices: view.invoices })
  const [balance, tx] = await Promise.all([
    walletBalance(s.id),
    prisma.walletTransaction.findMany({ where: { studentId: s.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
  ])
  return successResponse({
    hidden: false,
    invoices: view.invoices,
    studentId: s.id,
    balance,
    transactions: tx.map((t) => ({ id: t.id, type: t.type, amount: Number(t.amount), note: t.note, createdAt: t.createdAt, topUpId: t.topUpId, paymentId: t.paymentId })),
  })
}
