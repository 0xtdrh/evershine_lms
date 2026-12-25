/**
 * GET    /api/fees/[id] — fetch single fee invoice details
 * PATCH  /api/fees/[id] — update invoice notes/status (cancel)
 * DELETE /api/fees/[id] — delete an unpaid invoice
 */

import { holdForManager } from '@/lib/discounts/hand-approval'
import { canSeeInvoice } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { catchInvoiceChanged, InvoiceChangedError, lockUnchangedInvoice } from '@/lib/fees/guarded-payment'
import { retryTx } from '@/lib/db/retry'
import { closedMonthMessage } from '@/lib/month-close/guard'
import { updateChallanSchema } from '@/lib/validation/fee'
import { paymentAccountsSnapshot } from '@/lib/fees/payment-settings'
import type { Role } from '@prisma/client'
import { withMonthLock } from '@/lib/month-close/with-lock'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  // Portal roles have no staff `fees` permission; they are allowed here by
  // role because this handler filters to their own / their children's invoices.
  const isPortalRole = ['STUDENT', 'PARENT', 'GUARDIAN'].includes(session.user.role)
  if (!isPortalRole && !checkPermission(session.user.role as Role, 'fees', 'read')) return errors.forbidden()

  const { id } = await params

  const invoice = await prisma.feeInvoice.findUnique({
    where: { id },
    include: {
      items: true,
      // fixes 15/11 (I01): the printed invoice shows the address of the GROUP's branch
      classSection: { select: { campus: { select: { name: true, address: true } } } },
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          registrationNumber: true,
          rollNumber: true,
          dueAmount: true,
          campus: { select: { id: true, name: true, code: true, address: true } },
          batch: { select: { id: true, name: true } },
          class: { select: { id: true, name: true, grade: true } },
          enrollments: {
            where: { status: 'ACTIVE' },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              status: true,
              rollNumber: true,
              classSection: {
                select: {
                  className: true,
                  sectionName: true,
                  shift: { select: { name: true, code: true } },
                },
              },
            },
          },
        },
      },
    },
  })

  if (!invoice) return errors.notFound('Fee Invoice')
  // M0: staff open invoices of their places only
  if (!isPortalRole && !(await canSeeInvoice(session.user, id))) return errors.forbidden()

  // Row-level scope: Students/Parents can only see their own invoices
  if (['STUDENT', 'PARENT', 'GUARDIAN'].includes(session.user.role)) {
    const isStudent = session.user.role === 'STUDENT'
    if (isStudent) {
      // owner 7/12: invoices hidden by the parent are hidden here too
      const view = await (await import('@/lib/family/student-money')).studentMoneyView(session.user.id)
      if (!view?.invoices || view.studentId !== invoice.studentId) return errors.forbidden()
    } else {
      const linked = await prisma.student.findFirst({
        where: {
          id: invoice.studentId,
          OR: [
            { parents: { some: { userId: session.user.id } } },
            { guardians: { some: { userId: session.user.id } } },
          ],
        },
        select: { id: true },
      })
      if (!linked) return errors.forbidden()
      if (!(await (await import('@/lib/family/access')).parentMay(session.user.id, invoice.studentId, 'MONEY'))) return errors.forbidden() // X13
    }
  }

  // Older issued challans may predate the canonical payment snapshot. Keep
  // their historical row intact while ensuring every displayed/issued copy
  // contains the current verified instructions.
  // Discount breakdown (InvoiceDiscount rows; FeeInvoice.discount is the total).
  const discountLines = await prisma.invoiceDiscount.findMany({
    where: { invoiceId: invoice.id },
    select: { label: true, amount: true },
    orderBy: { amount: 'desc' },
  })
  // Payments on this invoice, each with its receipt (/receipts/[paymentId]).
  const payments = await prisma.feePayment.findMany({
    where: { invoiceId: invoice.id },
    select: { id: true, amount: true, paymentDate: true, paymentMethod: true, receiptNumber: true, status: true },
    orderBy: { createdAt: 'asc' },
  })
  return successResponse({
    ...invoice,
    payments: payments.map((pm) => ({ ...pm, amount: Number(pm.amount) })),
    bankAccounts: await paymentAccountsSnapshot(),
    discountLines: discountLines.map((l) => ({ label: l.label, amount: Number(l.amount) })),
  })
}

async function PATCH_(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'fees', 'update')) return errors.forbidden()

  const { id } = await params
  if (!(await canSeeInvoice(session.user, id))) return errors.forbidden()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }

  const parsed = updateChallanSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const input = parsed.data

  const invoice = await prisma.feeInvoice.findUnique({
    where: { id },
    include: {
      items: true,
      student: { select: { dueAmount: true } },
    },
  })

  if (!invoice) return errors.notFound('Fee Invoice')

  const paidAmount = Number(invoice.paidAmount)
  const hasFinancialEdits = input.month !== undefined || input.academicYear !== undefined
    || input.dueDate !== undefined || input.items !== undefined
    || input.discount !== undefined || input.lateFee !== undefined
  if (hasFinancialEdits && paidAmount > 0) {
    return errors.conflict('Paid or partially paid invoices cannot be edited')
  }
  if (input.status === 'CANCELLED' && paidAmount > 0) {
    return errors.conflict('Paid or partially paid invoices cannot be cancelled')
  }
  // hunt 18/12: a paid / part-paid invoice never goes back to «issued» by hand (reports and lesson locks read it as unpaid)
  if (input.status === 'ISSUED' && paidAmount > 0 && invoice.status !== 'ISSUED') {
    return errors.conflict('Money was paid on this invoice: it cannot go back to «issued» · الفاتورة دي عليها فلوس: ماينفعش ترجع «صادرة»')
  }
  if (invoice.status === 'CANCELLED' && hasFinancialEdits && input.status !== 'ISSUED') {
    return errors.conflict('Reissue the cancelled invoice before editing it')
  }
  // a03: an invoice made in a closed month keeps its amounts and status (notes may still be added)
  if (hasFinancialEdits || input.status !== undefined) {
    const closed = await closedMonthMessage('FeeInvoice', invoice)
    if (closed) return errors.monthLocked(closed)
  }

  const nextItems = input.items ?? invoice.items.map((item) => ({
    description: item.description,
    amount: Number(item.amount),
  }))
  const nextSubtotal = nextItems.reduce((sum, item) => sum + item.amount, 0)
  const nextDiscount = input.discount ?? Number(invoice.discount)
  const nextLateFee = input.lateFee ?? Number(invoice.lateFee)
  const nextTotal = nextSubtotal - nextDiscount + nextLateFee
  if (nextTotal < 0) return errors.validation({ errors: [{ path: ['items'], message: 'Total amount cannot be negative' }] } as never)

  // S2670 (owner 25/12): a bigger discount above the limit waits for a manager; the invoice stays as it is
  if (input.discount !== undefined || input.items !== undefined) {
    const waits = await holdForManager({ id: session.user.id, role: session.user.role }, { kind: 'EDIT', studentId: invoice.studentId, invoiceId: id, subtotal: nextSubtotal, discount: nextDiscount, body: input }, { subtotal: Number(invoice.subtotal), discount: Number(invoice.discount) })
    if (waits) return successResponse(waits, { status: 202 })
  }

  const nextStatus = input.status ?? invoice.status
  const updateData: Record<string, unknown> = {
    ...(input.month !== undefined && { month: input.month }),
    ...(input.academicYear !== undefined && { academicYear: input.academicYear }),
    ...(input.dueDate !== undefined && { dueDate: new Date(input.dueDate) }),
    ...(hasFinancialEdits && { subtotal: nextSubtotal, discount: nextDiscount, lateFee: nextLateFee, totalAmount: nextTotal }),
    ...(input.notes !== undefined && { notes: input.notes }),
    ...(input.status !== undefined && { status: nextStatus }),
  }

  const oldOutstanding = invoice.status === 'CANCELLED' ? 0 : Number(invoice.totalAmount)
  const newOutstanding = nextStatus === 'CANCELLED' ? 0 : nextTotal
  const dueDelta = newOutstanding - oldOutstanding

  const updated = await catchInvoiceChanged(() => retryTx(async (tx) => {
    await lockUnchangedInvoice(tx, invoice) // paid / edited since the read above = refused
    if (input.items !== undefined) {
      await tx.feeItem.deleteMany({ where: { invoiceId: id } })
    }

    await tx.feeInvoice.update({
      where: { id },
      data: updateData,
    })

    if (input.items !== undefined && nextItems.length > 0) {
      await tx.feeItem.createMany({
        data: nextItems.map((item) => ({ invoiceId: id, description: item.description, amount: item.amount })),
      })
    }

    if (dueDelta !== 0) {
      const remainingStudentDue = Math.max(0, Number(invoice.student.dueAmount) + dueDelta)
      await tx.student.update({
        where: { id: invoice.studentId },
        data: {
          dueAmount: remainingStudentDue,
        },
      })
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'FeeInvoice',
        entityId: id,
        changes: { ...updateData, dueDelta },
      },
    })

    return tx.feeInvoice.findUnique({ where: { id }, include: { items: true } })
  }))
  if (updated instanceof InvoiceChangedError) return errors.conflict(updated.message)

  return successResponse(updated, { message: nextStatus === 'CANCELLED' ? 'Invoice cancelled successfully' : 'Invoice updated successfully' })
}

async function DELETE_(request: NextRequest, { params }: RouteParams) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'fees', 'delete')) return errors.forbidden()

  const { id } = await params
  if (!(await canSeeInvoice(session.user, id))) return errors.forbidden()

  const invoice = await prisma.feeInvoice.findUnique({
    where: { id },
    select: { id: true, status: true, studentId: true, classSectionId: true, createdAt: true, totalAmount: true, paidAmount: true, refundedAmount: true, student: { select: { dueAmount: true } } },
  })

  if (!invoice) return errors.notFound('Fee Invoice')
  const paidRows = await prisma.feePayment.count({ where: { invoiceId: id } })
  if (invoice.status === 'PAID' || invoice.status === 'PARTIALLY_PAID' || Number(invoice.paidAmount) > 0 || Number(invoice.refundedAmount) > 0 || paidRows > 0) {
    return errors.conflict('Cannot delete an invoice that has payments · الفاتورة دي عليها فلوس، مابتتمسحش (ألغيها أو اعمل استرداد)')
  }
  const closed = await closedMonthMessage('FeeInvoice', invoice)
  if (closed) return errors.monthLocked(closed)

  const gone = await catchInvoiceChanged(() => retryTx(async (tx) => {
    await lockUnchangedInvoice(tx, invoice)
    // Delete line items first
    await tx.feeItem.deleteMany({ where: { invoiceId: id } })
    // night hunt 7/12: rows that only point at this invoice by id used to stay behind — a one-time discount stayed «used»,
    // a platform fee stayed «charged» (so it was never charged again) and the instalment plan pointed at nothing.
    for (const d of await tx.invoiceDiscount.findMany({ where: { invoiceId: id, assignmentId: { not: null } }, select: { assignmentId: true } })) {
      await tx.discountAssignment.updateMany({ where: { id: d.assignmentId!, timesUsed: { gt: 0 } }, data: { timesUsed: { decrement: 1 } } })
    }
    await tx.invoiceDiscount.deleteMany({ where: { invoiceId: id } })
    await tx.studentFeeCharge.deleteMany({ where: { invoiceId: id } })
    await tx.invoiceInstallment.deleteMany({ where: { invoiceId: id } })

    // Delete invoice itself
    await tx.feeInvoice.delete({ where: { id } })

    // Deduct student dueAmount if it wasn't cancelled already, without negative dues.
    if (invoice.status !== 'CANCELLED') {
      const remainingStudentDue = Math.max(0, Number(invoice.student.dueAmount) - Number(invoice.totalAmount))
      await tx.student.update({
        where: { id: invoice.studentId },
        data: {
          dueAmount: remainingStudentDue,
        },
      })
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'DELETE',
        entityType: 'FeeInvoice',
        entityId: id,
        changes: { challanNumber: id },
      },
    })
  }))
  if (gone instanceof InvoiceChangedError) return errors.conflict(gone.message)

  return successResponse(null, { message: 'Invoice deleted successfully' })
}

// a03: a write into a closed month answers 409 with the reason
export const PATCH = withMonthLock(PATCH_)
export const DELETE = withMonthLock(DELETE_)
