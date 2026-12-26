import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { paymentErrorResponse, recordPayment } from '@/lib/fees/record-payment'
import { PROOF_METHOD } from '@/lib/fees/payment-settings'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { proofApprovalProblem } from '@/lib/fees/proof-guard'
import { z } from 'zod'
import type { Role, InvoiceStatus } from '@prisma/client'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { canSeeInvoice } from '@/lib/places/server'
import { notifyProofDecision } from '@/lib/fees/proof-notify'
import { noteText } from '@/lib/validation/note'

const verifyProofSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  remarks: noteText().optional(),
  /** Optional: exact amount student paid (for partial approval). Defaults to full remaining balance. */
  paidAmount: z.number().positive('Paid amount must be greater than zero').max(10_000_000).optional(),
  /** S1314: the receipt picture the staff member looked at (approval refused if it changed) */
  seenProofUrl: z.string().max(1000).optional(),
})

async function POST_(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'fees', 'update')) return errors.forbidden()

  const { id: invoiceId } = await params
  if (!(await canSeeInvoice(session.user, invoiceId))) return errors.forbidden()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }

  const parsed = verifyProofSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const { action, remarks, paidAmount, seenProofUrl } = parsed.data

  const invoice = await prisma.feeInvoice.findUnique({
    where: { id: invoiceId },
    select: { 
      id: true, 
      challanNumber: true,
      studentId: true, 
      status: true,
      proofStatus: true,
      totalAmount: true,
      paidAmount: true,
      proofRemarks: true,
      classSectionId: true,
      proofDeclaredAmount: true,
      proofUrl: true,
      student: { select: { userId: true, dueAmount: true } },
    },
  })

  if (!invoice) return errors.notFound('Fee invoice')
  if (invoice.proofStatus !== 'PENDING') return errors.conflict('Invoice does not have a pending proof')
  if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') return errors.conflict('Invoice is already paid or cancelled')

  const remaining = Number(invoice.totalAmount) - Number(invoice.paidAmount)

  // S1314: the same receipt the staff member saw, and an amount when the parent wrote none
  if (action === 'APPROVE') {
    const bad = proofApprovalProblem({ seenProofUrl, currentProofUrl: invoice.proofUrl, paidAmount, declaredAmount: invoice.proofDeclaredAmount ? Number(invoice.proofDeclaredAmount) : null })
    if (bad) return errorResponse(bad.code, bad.message, bad.status)
  }

  if (action === 'APPROVE' && invoice.classSectionId) {
    const group = await prisma.classSection.findUnique({
      where: { id: invoice.classSectionId },
      select: { installmentsAllowed: true },
    })
    const intendedAmount = paidAmount ?? (invoice.proofDeclaredAmount ? Number(invoice.proofDeclaredAmount) : remaining)
    if (group && !group.installmentsAllowed && intendedAmount < remaining) {
      return errors.conflict('This group does not allow installments — approve for the full remaining balance')
    }
  }

  if (action === 'APPROVE') {
    // Amount: what staff typed, or what the parent declared, or the whole balance.
    const declaredAmount = invoice.proofDeclaredAmount ? Number(invoice.proofDeclaredAmount) : null
    const amountToPay = paidAmount ? Math.min(paidAmount, remaining) : declaredAmount ? Math.min(declaredAmount, remaining) : remaining
    const willBePaid = Number(invoice.paidAmount) + amountToPay >= Number(invoice.totalAmount)
    const r = await recordPayment({
      invoiceId,
      amount: amountToPay,
      method: PROOF_METHOD,
      source: 'PROOF',
      onlyIf: { proofStatus: 'PENDING' }, // security night 25/12: one decision per receipt, even when two people press together
      receivedBy: session.user.id,
      transactionId: 'MANUAL_PROOF',
      remarks: remarks ?? 'Approved from uploaded proof',
      invoiceUpdate: {
        proofStatus: 'APPROVED',
        proofDeclaredAmount: null,
        proofRemarks: remarks ? `Admin: ${remarks}` : invoice.proofRemarks,
        // Partly paid: clear the proof so the parent can upload one for the rest.
        ...(!willBePaid && { proofUrl: null, proofRemarks: null, proofUploadedAt: null }),
      },
      audit: { action: 'UPDATE', entityType: 'FeeInvoice', extra: { proofStatus: 'APPROVED', amountApproved: amountToPay } },
    })
    if ('code' in r) return paymentErrorResponse(r)
    await notifyProofDecision(invoice.studentId, invoice.student.userId, {
          title: r.invoiceStatus === 'PAID' ? 'Fee Payment Approved — Fully Paid' : 'Fee Payment Approved — Partial',
          message: r.invoiceStatus === 'PAID'
            ? `Your payment proof for invoice #${invoice.challanNumber || invoiceId} has been verified. Your fee is now fully paid. Receipt ${r.receiptNumber}.`
            : `Your payment of EGP ${r.amount.toLocaleString()} for invoice #${invoice.challanNumber || invoiceId} has been verified. Remaining: EGP ${r.remaining.toLocaleString()}. Receipt ${r.receiptNumber}.`,
          titleAr: r.invoiceStatus === 'PAID' ? 'الدفع اتقبل — الفاتورة اتدفعت كلها' : 'الدفع اتقبل — جزء',
          messageAr: r.invoiceStatus === 'PAID'
            ? `إيصال الدفع لفاتورة #${invoice.challanNumber} اتراجع، والفاتورة اتدفعت كلها. إيصال ${r.receiptNumber}.`
            : `اتقبل دفع ${r.amount.toLocaleString()} ج.م لفاتورة #${invoice.challanNumber}. الباقي ${r.remaining.toLocaleString()} ج.م. إيصال ${r.receiptNumber}.`,
          relatedId: invoiceId,
    })
    const updatedInvoice = await prisma.feeInvoice.findUnique({ where: { id: invoiceId } })
    return successResponse({ ...updatedInvoice, receiptNumber: r.receiptNumber, paymentId: r.payment.id }, { message: 'Payment proof approved successfully' })
  }

  // Reject
  const updatedInvoice = await prisma.$transaction(async (tx) => {
    const took = await tx.feeInvoice.updateMany({
      where: { id: invoiceId, proofStatus: 'PENDING' },
      data: {
        proofStatus: 'REJECTED',
        proofRemarks: remarks ? `Admin Rejection: ${remarks}` : invoice.proofRemarks,
      },
    })
    if (took.count !== 1) return null // someone approved it a moment ago: the family must not get «rejected» too
    const res = await tx.feeInvoice.findUnique({ where: { id: invoiceId } })
    await tx.auditLog.create({
      data: { userId: session.user.id, action: 'UPDATE', entityType: 'FeeInvoice', entityId: invoiceId, changes: { proofStatus: 'REJECTED' } },
    })
    return res
  })
  if (!updatedInvoice) return errors.conflict('Someone else decided this receipt just now, refresh the page · حد تاني قرر في الإيصال ده دلوقتي، حدّث الصفحة')
  await notifyProofDecision(invoice.studentId, invoice.student.userId, {
    title: 'Fee Payment Rejected',
    message: `Your payment proof for invoice #${invoice.challanNumber || invoiceId} was rejected. ${remarks ? `Reason: ${remarks}` : 'Please contact the accounts office.'}`,
    titleAr: 'إيصال الدفع اترفض',
    messageAr: `إيصال الدفع لفاتورة #${invoice.challanNumber || invoiceId} اترفض.${remarks ? ` السبب: ${remarks}` : ' كلّم الحسابات.'}`,
    relatedId: invoiceId,
  })
  return successResponse(updatedInvoice, { message: 'Payment proof rejected successfully' })
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
