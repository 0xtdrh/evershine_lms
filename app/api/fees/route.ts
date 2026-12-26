/**
 * GET  /api/fees  — list fee invoices with filters
 * POST /api/fees  — generate a new fee challan
 *
 * WHY challan number format ESA/{YY-YY}/{month}/{seq}:
 * Provides human-readable traceability. Bank tellers reference this number
 * when recording deposits.
 */

import { holdForManager } from '@/lib/discounts/hand-approval'
import { overdueInvoiceWhere } from '@/lib/fees/overdue'
import { cairoToday } from '@/lib/dates/cairo'
import { PENDING_PROOF } from '@/lib/fees/pending-proof'
import { canSeeStudent, invoiceWhere, requestPlaces } from '@/lib/places/server'
import { studentSearchOr } from '@/lib/students/name-search'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse, createdResponse, paginatedResponse } from '@/lib/api-response'
import { generateChallanSchema, feeQuerySchema } from '@/lib/validation/fee'
import { paymentAccountsSnapshot } from '@/lib/fees/payment-settings'
import { createWithInvoiceNumber } from '@/lib/fees/challan-number'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import type { Role } from '@prisma/client'
import { withMonthLock } from '@/lib/month-close/with-lock'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  // Portal roles have no staff `fees` permission; they are allowed here by
  // role because this handler filters to their own / their children's invoices.
  const isPortalRole = ['STUDENT', 'PARENT', 'GUARDIAN'].includes(session.user.role)
  if (!isPortalRole && !checkPermission(session.user.role as Role, 'fees', 'read')) return errors.forbidden()

  const { searchParams } = new URL(request.url)
  const parsed = feeQuerySchema.safeParse(Object.fromEntries(searchParams))
  if (!parsed.success) return errors.validation(parsed.error)

  const { page, limit, studentId, status, proofStatus, month, academicYear, search } = parsed.data

  let where: any = {
    // S2533: the filter shows what the «overdue» number counts (a part-paid or not yet flagged late invoice too)
    ...(status === 'OVERDUE' ? overdueInvoiceWhere(cairoToday()) : status && { status }),
    ...(proofStatus === 'PENDING' && !status ? PENDING_PROOF : proofStatus && { proofStatus }),
    // WHY no mode: 'insensitive' — MySQL utf8mb4_unicode_ci collation handles
    // case-insensitive LIKE natively. mode: 'insensitive' is PostgreSQL-only.
    ...(month && { month: { contains: month } }),
    ...(academicYear && { academicYear }),
  }

  // WHY: Students and Parents only see their own fee records securely, bypassing client-provided filters
  if (session.user.role === 'STUDENT') {
    // owner 7/12: the parent may hide the invoices from the child (no family account = always shown)
    const view = await (await import('@/lib/family/student-money')).studentMoneyView(session.user.id)
    where.studentId = view?.invoices ? view.studentId : 'NO_STUDENT'
  } else if (['PARENT', 'GUARDIAN'].includes(session.user.role)) {
    const children = await prisma.student.findMany({
      where: {
        OR: [
          { parents: { some: { userId: session.user.id } } },
          { guardians: { some: { userId: session.user.id } } },
        ],
      },
      select: { id: true },
    })
    // X13: children whose money the branch switched off for this parent are left out
    const noMoney = await (await import('@/lib/family/access')).childrenWithout(session.user.id, 'MONEY')
    const childrenIds = children.map(c => c.id).filter((id) => !noMoney.includes(id))
    if (studentId) {
      where.studentId = childrenIds.includes(studentId) ? studentId : 'NO_STUDENT'
    } else {
      where.studentId = { in: childrenIds.length > 0 ? childrenIds : ['NO_STUDENT'] }
    }
  } else {
    // Admin/Accountant role — M0: invoices of the person's places only
    if (studentId) where.studentId = studentId
    Object.assign(where, invoiceWhere(await requestPlaces(session.user)))
  }

  // final test 18/11: the search used to run in the browser on the 20 invoices of the page only
  if (search) {
    where = { AND: [where, { OR: [{ challanNumber: { contains: search } }, { student: { OR: studentSearchOr(search) } }] }] }
  }

  const activeYear = await getActiveAcademicYear()
  const [total, invoices] = await prisma.$transaction([
    prisma.feeInvoice.count({ where }),
    prisma.feeInvoice.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        items: true,
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            registrationNumber: true,
            campus: { select: { name: true } },
            batch: { select: { name: true } },
            class: { select: { name: true } },
            section: true,
            enrollments: {
              where: {
                status: 'ACTIVE',
                ...(activeYear ? { academicYearId: activeYear.id } : {}),
              },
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
        payments: { where: { status: 'COMPLETED' }, orderBy: { createdAt: 'desc' }, take: 5 },
      },
    }),
  ])

  return paginatedResponse(invoices, { page, limit, total })
}


async function POST_(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return errors.unauthorized()
    if (!checkPermission(session.user.role as Role, 'fees', 'create')) return errors.forbidden()

    let body: any
    try {
      body = await request.json()
    } catch {
      return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
    }

    const parsed = generateChallanSchema.safeParse(body)
    if (!parsed.success) {
      return errors.validation(parsed.error)
    }

    const { studentId, month, academicYear, dueDate, items, discount, lateFee, notes } = parsed.data

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        isActive: true,
        firstName: true,
        lastName: true,
        rollNumber: true,
        registrationNumber: true,
      },
    })
    if (!student || !student.isActive || !(await canSeeStudent(session.user, student.id))) {
      return errors.notFound('Student')
    }

    const duplicate = await prisma.feeInvoice.findFirst({
      where: { studentId, month, academicYear, status: { not: 'CANCELLED' } },
      select: { challanNumber: true },
    })
    if (duplicate) {
      return errors.conflict(
        `A challan for ${month} (${academicYear}) already exists: ${duplicate.challanNumber}`
      )
    }

    // Payment instructions come from Settings > Payments (server-owned).
    const bankAccounts = await paymentAccountsSnapshot()

    const subtotal = items.reduce((sum, item) => sum + item.amount, 0)
    const totalAmount = subtotal - discount + lateFee
    // hunt 18/12: a discount bigger than the items made a negative invoice (lowered the student's due + the reports)
    if (totalAmount < 0) return errors.validation({ errors: [{ path: ['discount'], message: 'The discount is bigger than the invoice · الخصم أكبر من الفاتورة' }] } as never)

    // S2670 (owner 25/12): a discount above the limit waits for a manager; nothing is made yet
    const waits = await holdForManager({ id: session.user.id, role: session.user.role }, { kind: 'FEES', studentId, subtotal, discount, body: parsed.data })
    if (waits) return successResponse(waits, { status: 202 })

    // WHY 30s timeout: challan generation involves creating invoice + items + audit log
    // Default 5s timeout is too short for slower DB operations; 30s ensures completion
    const invoice = await prisma.$transaction(
      async (tx) => {
        const newInvoice = await createWithInvoiceNumber((challanNumber) => tx.feeInvoice.create({
          data: {
            challanNumber,
            studentId,
            month,
            academicYear,
            dueDate: new Date(dueDate),
            subtotal,
            discount,
            lateFee,
            totalAmount,
            status: totalAmount === 0 ? 'PAID' : 'ISSUED', // S2548: a fully discounted invoice owes nothing (it was «late, 0 EGP» for ever)
            // Payment instructions are canonical server-owned data. The client
            // may display them, but cannot replace them on a financial record.
            bankAccounts,
            notes: notes ?? null,
            issuedBy: session.user.id,
            items: {
              create: items.map((item) => ({
                description: item.description,
                amount: item.amount,
              })),
            },
          },
          include: { items: true },
        }), tx)
        const challanNumber = newInvoice.challanNumber

        await tx.auditLog.create({
          data: {
            userId: session.user.id,
            action: 'CREATE',
            entityType: 'FeeInvoice',
            entityId: newInvoice.id,
            changes: { challanNumber, studentId, totalAmount },
          },
        })

        await tx.student.update({
          where: { id: studentId },
          data: {
            dueAmount: { increment: totalAmount },
            feeStatus: 'PENDING',
          },
        })

        return newInvoice
      },
      { timeout: 30000 }
    )

    return createdResponse(invoice, `Invoice ${invoice.challanNumber} generated successfully`)
  } catch (error: any) {
    console.error('[GENERATE_CHALLAN_ERROR]', error)
    if (error.code === 'P2002') {
      return errors.conflict(
        'A fee challan with this generated challan number already exists. Please verify student records or update the period.'
      )
    }
    return errors.internal()
  }
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
