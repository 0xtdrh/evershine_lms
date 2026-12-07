/**
 * GET /api/accountant/expenses/export
 * Streams an Excel export of expenses based on query filters.
 */

import { logSensitive } from '@/lib/sensitive/engine'
import { expenseCategoryNamer } from '@/lib/treasury/expense-category'
import { campusWhere, narrow } from '@/lib/places/rules'
import { requestPlaces } from '@/lib/places/server'
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors } from '@/lib/api-response'
import { expenseExportSchema } from '@/lib/validation/expense'
import { buildExpenseReport } from '@/lib/excel/expense-report'
import { getExpenseColumnSupport } from '@/lib/accounting/expense-columns'
import { cairoToday } from '@/lib/dates/cairo'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  if (!checkPermission(session.user.role, 'expenses', 'export')) {
    return errors.forbidden('Only finance staff and admins can export expenses')
  }

  const { searchParams } = new URL(request.url)
  const rawParams = Object.fromEntries(searchParams)
  const parsed = expenseExportSchema.passthrough().safeParse(rawParams)
  if (!parsed.success) return errors.validation(parsed.error)

  const { category, startDate, endDate, period, campusId: queryCampusId } = parsed.data

  // M0: expenses of the person's places (the place filter can only narrow)
  const places = narrow(await requestPlaces(session.user), queryCampusId)

  let dateFilter = {}
  if (startDate && endDate) {
    dateFilter = { gte: new Date(startDate), lte: new Date(endDate) }
  } else if (period) {
    const now = new Date()
    let start = new Date()
    switch (period) {
      case 'daily':   start = new Date(now.setHours(0, 0, 0, 0)); break
      case 'weekly':  start = new Date(now.setDate(now.getDate() - 7)); break
      case 'monthly': start = new Date(now.getFullYear(), now.getMonth(), 1); break
      case 'yearly':  start = new Date(now.getFullYear(), 0, 1); break
    }
    dateFilter = { gte: start }
  }

  const where = {
    isDeleted: false,
    ...campusWhere(places),
    ...(category ? { category } : {}),
    ...(Object.keys(dateFilter).length > 0 ? { date: dateFilter } : {}),
  }

  const supportedColumns = await getExpenseColumnSupport()
  const expenses = await prisma.expense.findMany({
    where,
    orderBy: { date: 'desc' },
    select: {
      id: true,
      title: true,
      description: true,
      amount: true,
      category: true,
      categoryId: true,
      date: true,
      campusId: true,
      campus: { select: { name: true } },
      receiptUrl: true,
      notes: true,
      ...(supportedColumns.paymentSource ? { paymentSource: true } : {}),
      ...(supportedColumns.paymentReference ? { paymentReference: true } : {}),
      recordedBy: true,
      isApproved: true,
      approvedBy: true,
      isDeleted: true,
      createdAt: true,
      updatedAt: true,
      accountant: {
        select: { firstName: true, lastName: true },
      },
      recordedByUser: {
        select: { email: true },
      },
    },
  })

  // FIN-3: show the owner's category names
  const namer = await expenseCategoryNamer()
  const named = expenses.map((e) => ({ ...e, category: namer({ categoryId: (e as { categoryId?: string | null }).categoryId, category: e.category }).en }))
  const workbook = await buildExpenseReport(named as unknown as Parameters<typeof buildExpenseReport>[0], { start: startDate, end: endDate, category })

  // Use a modern approach for streaming the ExcelJS workbook into a Web Response.
  // ExcelJS writes a Buffer-like payload; convert it to a pure ArrayBuffer for NextResponse compatibility.
  const workbookBuffer = await workbook.xlsx.writeBuffer()
  const payload = new Uint8Array(workbookBuffer).buffer

  await logSensitive(session.user.id, 'EXPORT', null, 'expenses') // step 8: «who saw what»
  return new NextResponse(payload, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="expenses-${cairoToday()}.xlsx"`,
    },
  })
}
