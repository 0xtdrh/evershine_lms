import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { prisma } from '@/lib/prisma'
import { calculatePenaltyAmount } from '@/lib/academic/engine'

export async function GET(request: NextRequest) {
  if (!isAuthorizedCronRequest(request, 'fee-penalties')) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const overdue = await prisma.feeInvoice.findMany({
    where: {
      status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
      dueDate: { lt: now },
      isPenaltyApplied: false, paidAtPartner: false /* schools part هـ: paid at the school, never «overdue» from us */,
    },
    include: { student: { select: { campusId: true, batchId: true, userId: true } } },
    take: 500,
  })

  let applied = 0
  for (const invoice of overdue) {
    const policy =
      (await prisma.feePolicy.findFirst({
        where: { campusId: invoice.student.campusId, batchId: invoice.student.batchId, isActive: true },
      })) ??
      (await prisma.feePolicy.findFirst({
        where: { campusId: invoice.student.campusId, batchId: null, isActive: true },
      })) ??
      (await prisma.feePolicy.findFirst({ where: { campusId: null, batchId: null, isActive: true } }))

    if (!policy) continue

    const graceEnd = new Date(invoice.dueDate)
    graceEnd.setDate(graceEnd.getDate() + policy.graceDays)
    if (now < graceEnd) continue

    const base = Number(invoice.totalAmount) - Number(invoice.paidAmount)
    const penalty = calculatePenaltyAmount(
      policy.penaltyType,
      policy.penaltyValue,
      base,
      policy.maxPenalty
    )

    const systemUser = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
      select: { id: true },
    })

    const done = await prisma.$transaction(async (tx) => {
      // paid / cancelled / already penalised since the list was read = skipped
      const took = await tx.feeInvoice.updateMany({
        where: { id: invoice.id, paidAmount: invoice.paidAmount, totalAmount: invoice.totalAmount, status: invoice.status, isPenaltyApplied: false },
        data: {
          penaltyAmount: penalty,
          isPenaltyApplied: true,
          lateFee: { increment: penalty },
          totalAmount: { increment: penalty },
          status: 'OVERDUE',
        },
      })
      if (took.count !== 1) return false
      await tx.student.update({
        where: { id: invoice.studentId },
        data: { dueAmount: { increment: penalty }, totalFeeAmount: { increment: penalty } },
      })
      if (systemUser) {
        await tx.auditLog.create({
          data: {
            userId: systemUser.id,
            action: 'PENALTY',
            entityType: 'FeeInvoice',
            entityId: invoice.id,
            changes: { penalty, policyId: policy.id },
          },
        })
      }
      await tx.notification.create({
        data: {
          userId: invoice.student.userId,
          title: 'Fee penalty applied',
          message: `A late fee penalty of EGP ${penalty} was added to challan ${invoice.challanNumber}.`,
          titleAr: 'غرامة تأخير',
          messageAr: `اتضافت غرامة تأخير ${penalty} ج.م على فاتورة ${invoice.challanNumber}.`,
          type: 'GENERAL',
          relatedId: invoice.id,
        },
      })
      return true
    })
    if (done) applied++
  }

  return NextResponse.json({ success: true, applied, processed: overdue.length })
}
