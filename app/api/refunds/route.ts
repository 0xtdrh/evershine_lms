/**
 * GET  /api/refunds?status=&studentId= — refunds
 * POST /api/refunds — request a refund { invoiceId, amount, method CASH|WALLET, payoutMethod?, reason?, withdrawStudent? }
 *      refunds:create requests (PENDING); someone with refunds:approve is approved at once, except a big cash refund (S2615: a second person).
 */

import { canSeeInvoice, requestPlaces, visibleStudentIds } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Prisma, Role } from '@prisma/client'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { createdResponse, errorResponse, errors, successResponse } from '@/lib/api-response'
import { canApproveRefunds, requestRefund } from '@/lib/refunds/engine'
import { isActivePaymentMethod } from '@/lib/fees/payment-settings'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { getTreasurySettings } from '@/lib/treasury/engine'
import { refundNeedsTwo } from '@/lib/treasury/rules'
import { withOnce } from '@/lib/http/once'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.number().positive().max(10_000_000),
  method: z.enum(['CASH', 'WALLET']),
  payoutMethod: z.string().trim().max(50).optional().nullable(),
  reason: z.string().trim().max(500).optional().nullable(),
  withdrawStudent: z.boolean().optional(),
})

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'refunds', 'read')) return errors.forbidden()
  const role = session.user.role as Role
  const sp = new URL(request.url).searchParams
  const where: Prisma.RefundWhereInput = {}
  const status = sp.get('status')
  if (status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status)) where.status = status
  const studentId = sp.get('studentId')
  if (studentId) where.studentId = studentId
  // M0: refunds of the person's places (by student)
  const visible = await visibleStudentIds(await requestPlaces(session.user))
  if (visible) where.studentId = studentId ? (visible.includes(studentId) ? studentId : '__none__') : { in: visible }
  const rows = await prisma.refund.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 })
  const userIds = [...new Set(rows.flatMap((r) => [r.requestedById, r.approvedById]).filter(Boolean))] as string[]
  const [students, invoices, users] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.studentId))] } }, select: { id: true, firstName: true, lastName: true, registrationNumber: true } }),
    prisma.feeInvoice.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.invoiceId))] } }, select: { id: true, challanNumber: true, month: true } }),
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, displayName: true } }),
  ])
  const ts = await getTreasurySettings()
  const S = new Map(students.map((x) => [x.id, x]))
  const I = new Map(invoices.map((x) => [x.id, x]))
  const U = new Map(users.map((x) => [x.id, x.displayName || 'الإدارة' /* never an e-mail on screen (owner: names only) */]))
  return successResponse(
    rows.map((r) => ({
      ...r,
      amount: Number(r.amount),
      suggestedAmount: Number(r.suggestedAmount),
      student: S.get(r.studentId) ?? null,
      invoice: I.get(r.invoiceId) ?? null,
      requestedBy: U.get(r.requestedById) ?? null,
      // S2615: I asked for it, so I cannot approve it
      otherApproves: r.status === 'PENDING' && r.requestedById === session.user.id && role !== 'SUPER_ADMIN' && refundNeedsTwo({ method: r.method, amount: Number(r.amount) }, ts),
      approvedBy: r.approvedById ? U.get(r.approvedById) ?? null : null,
    }))
  )
}

async function POST_(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = session.user.role as Role
  if (!checkPermission(role, 'refunds', 'create') && !canApproveRefunds(role)) return errors.forbidden()
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.badRequest('Invalid JSON')
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const d = parsed.data
  if (d.method === 'CASH' && d.payoutMethod && !(await isActivePaymentMethod(d.payoutMethod))) {
    return errors.badRequest('Unknown payment method. Choose one from the list.')
  }
  // M0: refunds only on invoices of the person's places
  if (!(await canSeeInvoice(session.user, d.invoiceId!))) return errors.forbidden()
  const r = await requestRefund({
    invoiceId: d.invoiceId!,
    amount: d.amount!,
    method: d.method!,
    payoutMethod: d.payoutMethod ?? null,
    reason: d.reason ?? null,
    withdrawStudent: !!d.withdrawStudent,
    userId: session.user.id,
    role,
  })
  if ('message' in r) return errorResponse('REFUND_REFUSED', r.message, r.status)
  return createdResponse(r, r.status === 'APPROVED' ? 'Refund approved' : 'Sent for approval')
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withOnce(withMonthLock(POST_), ({ user, body }) => (checkPermission(user.role, 'refunds', 'create') || canApproveRefunds(user.role)) && canSeeInvoice(user, String(body?.invoiceId)))
