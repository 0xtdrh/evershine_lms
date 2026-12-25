/**
 * POST /api/accountant/fees/invoices
 * Generates a new FeeInvoice with items, updates Student dueAmount.
 */

import { canSeeStudent } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, createdResponse } from '@/lib/api-response'
import { accountantCreateInvoiceSchema } from '@/lib/validation/accountant-fee'
import { createWithInvoiceNumber } from '@/lib/fees/challan-number'
import { dispatchNotification } from '@/lib/notifications/in-app'
import { paymentAccountsSnapshot } from '@/lib/fees/payment-settings'
import { withMonthLock } from '@/lib/month-close/with-lock'

async function POST_(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  
  if (!checkPermission(session.user.role, 'fee_collection', 'create')) {
    return errors.forbidden('Only finance staff can generate invoices')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON body' }] } as never)
  }

  const parsed = accountantCreateInvoiceSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const data = parsed.data

  const student = await prisma.student.findUnique({
    where: { id: data.studentId },
    select: { id: true, campusId: true },
  })

  if (!student) return errors.notFound('Student not found')

  // M0: staff invoice students of their places only
  if (!(await canSeeStudent(session.user, student.id))) {
    return errors.forbidden('Cannot generate invoice for a student outside your places')
  }

  const bankAccounts = await paymentAccountsSnapshot()
  const totalItems = data.items.reduce((sum, item) => sum + item.amount, 0)
  const totalAmount = totalItems - data.discount
  // hunt 18/12: never a negative invoice
  if (totalAmount < 0) return errors.validation({ errors: [{ path: ['discount'], message: 'The discount is bigger than the invoice · الخصم أكبر من الفاتورة' }] } as never)

  const invoice = await prisma.$transaction(async (tx) => {
    // Create Invoice and Items
    const newInvoice = await createWithInvoiceNumber((challanNumber) => tx.feeInvoice.create({
      data: {
        challanNumber,
        studentId: data.studentId,
        month: data.month,
        academicYear: data.academicYear,
        subtotal: totalItems,
        totalAmount,
        dueDate: new Date(data.dueDate),
        status: totalAmount === 0 ? 'PAID' : 'ISSUED', // Skip DRAFT state for direct generation; S2548: nothing to pay = paid
        bankAccounts,
        discount: data.discount,
        notes: data.notes ?? null,
        issuedBy: session.user.id,
        items: {
          create: data.items.map(item => ({
            description: item.description,
            amount: item.amount,
          })),
        },
      },
    }), tx)
    const challanNumber = newInvoice.challanNumber

    // Update Student outstanding balance
    await tx.student.update({
      where: { id: data.studentId },
      data: {
        dueAmount: { increment: totalAmount },
        feeStatus: 'PENDING', // New invoice should set student fee status to pending
      },
    })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'CREATE',
        entityType: 'FeeInvoice',
        entityId: newInvoice.id,
        changes: { challanNumber, totalAmount, month: data.month },
      },
    })

    return newInvoice
  })

  // Notify Guardians
  dispatchNotification({
    type: 'FEE_INVOICE_GENERATED',
    invoiceId: invoice.id,
    studentId: invoice.studentId,
  })

  return createdResponse(invoice, 'Invoice generated successfully')
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
