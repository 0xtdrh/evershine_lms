/**
 * POST /api/accountant/fees/invoices
 * Generates a new FeeInvoice with items, updates Student dueAmount.
 */

import { canSeeStudent } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, createdResponse, successResponse } from '@/lib/api-response'
import { accountantCreateInvoiceSchema } from '@/lib/validation/accountant-fee'
import { makeManualInvoice } from '@/lib/fees/manual-invoice'
import { holdForManager } from '@/lib/discounts/hand-approval'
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

  if (await (await import('@/lib/students/stop')).isDeceased(student.id)) return errors.conflict('No new invoices for this student: ask the manager · مفيش فواتير جديدة للطالب ده: ارجعوا للمدير')

  const totalItems = data.items.reduce((sum, item) => sum + item.amount, 0)
  const totalAmount = totalItems - data.discount
  // hunt 18/12: never a negative invoice
  if (totalAmount < 0) return errors.validation({ errors: [{ path: ['discount'], message: 'The discount is bigger than the invoice · الخصم أكبر من الفاتورة' }] } as never)

  // S2670 (owner 25/12): a discount above the limit waits for a manager; nothing is made yet
  const waits = await holdForManager({ id: session.user.id, role: session.user.role }, { kind: 'NEW', studentId: student.id, subtotal: totalItems, discount: data.discount, body: data })
  if (waits) return successResponse(waits, { status: 202 })

  const invoice = await makeManualInvoice(session.user.id, data)

  return createdResponse(invoice, 'Invoice generated successfully')
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
