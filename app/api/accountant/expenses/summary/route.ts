/**
 * GET /api/accountant/expenses/summary — the numbers of the Accounting Hub cards,
 * counted on the server over EVERY expense of the person's places (the hub used to
 * add up only the last 8 rows it showed).
 *
 * Approved expenses only in the money totals (waiting ones are not spent yet, same
 * rule as the treasury and budgets); the waiting ones are counted apart.
 */

import { campusWhere } from '@/lib/places/rules'
import { requestPlaces } from '@/lib/places/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { cairoMonthStart, cairoToday } from '@/lib/dates/cairo'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role, 'expenses', 'read')) {
    return errors.forbidden('Only finance staff and admins can view expenses')
  }

  const places = await requestPlaces(session.user)
  const base = { isDeleted: false, ...campusWhere(places) }
  const monthStart = cairoMonthStart(cairoToday().slice(0, 7))

  const [all, month, waiting, categories] = await Promise.all([
    prisma.expense.aggregate({ where: { ...base, isApproved: true }, _sum: { amount: true } }),
    prisma.expense.aggregate({ where: { ...base, isApproved: true, date: { gte: monthStart } }, _sum: { amount: true } }),
    prisma.expense.aggregate({ where: { ...base, isApproved: false }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.expense.groupBy({ by: ['category'], where: base }),
  ])

  return successResponse({
    total: Number(all._sum.amount ?? 0),
    thisMonth: Number(month._sum.amount ?? 0),
    waitingCount: waiting._count._all,
    waitingAmount: Number(waiting._sum.amount ?? 0),
    categories: categories.length,
  })
}
