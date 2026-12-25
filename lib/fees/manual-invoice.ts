/** The accountant's hand-made invoice: used by its route and by a manager who approves one with a big discount (S2670). */
import { prisma } from '@/lib/prisma'
import type { AccountantCreateInvoiceInput } from '@/lib/validation/accountant-fee'
import { createWithInvoiceNumber } from '@/lib/fees/challan-number'
import { dispatchNotification } from '@/lib/notifications/in-app'
import { paymentAccountsSnapshot } from '@/lib/fees/payment-settings'

export async function makeManualInvoice(userId: string, data: AccountantCreateInvoiceInput) {
  const bankAccounts = await paymentAccountsSnapshot()
  const totalItems = data.items.reduce((sum, item) => sum + item.amount, 0)
  const totalAmount = totalItems - data.discount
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
        issuedBy: userId,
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
        userId: userId,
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
  return invoice
}
