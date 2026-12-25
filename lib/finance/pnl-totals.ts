/**
 * The P&L numbers for a period and one place (null = company) — ONE function for "make a P&L statement", "regenerate"
 * and the monthly financial report (a03, 2026-10-26), so they never disagree again (regenerate used to forget refunds).
 * Income = payments received in the period − refunds approved in the period (cash back and wallet credit alike; wallet
 * money comes back as income when it is spent). Expenses = approved expenses dated in the period + the salary slips OF
 * the period (owner 2026-10-26: a salary belongs to its salary month, not to the day the slip was last edited), not
 * cancelled / rejected / deleted. Server-only.
 */

import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { expenseCategoryNamer } from '@/lib/treasury/expense-category'
import { dealAdjustment } from '@/lib/partners/deal'

const num = (v: unknown) => Number(v ?? 0)

/** Users who work in a place (any staff role's profile). */
export async function staffUserIdsOf(campusId: string): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: {
      OR: [
        { teacher: { campusId } }, { admin: { campusId } }, { accountant: { campusId } },
        { branchManager: { campusId } }, { secretary: { campusId } }, { marketingStaff: { campusId } },
      ],
    },
    select: { id: true },
  })
  return rows.map((u) => u.id)
}

export function salaryWhereFor(start: Date, end: Date): Prisma.SalarySlipWhereInput {
  return { isDeleted: false, status: { not: 'CANCELLED' }, approvalStatus: { not: 'REJECTED' }, salaryPeriodStart: { gte: start, lte: end } }
}

export async function plTotals(start: Date, end: Date, campusId: string | null) {
  const feeWhere: Prisma.FeePaymentWhereInput = {
    status: { equals: 'COMPLETED' },
    paymentDate: { gte: start, lte: end },
    ...(campusId ? { student: { is: { campusId } } } : {}),
  }
  const expenseWhere: Prisma.ExpenseWhereInput = {
    isDeleted: false,
    isApproved: true,
    date: { gte: start, lte: end },
    ...(campusId ? { campusId } : {}),
  }
  let salaryWhere = salaryWhereFor(start, end)
  if (campusId) salaryWhere = { ...salaryWhere, employeeId: { in: await staffUserIdsOf(campusId) } }
  const refundWhere: Prisma.RefundWhereInput = {
    status: 'APPROVED',
    approvedAt: { gte: start, lte: end },
    ...(campusId ? { studentId: { in: (await prisma.student.findMany({ where: { campusId }, select: { id: true } })).map((s) => s.id) } } : {}),
  }

  const [feeAgg, expenseAgg, salaryAgg, refundAgg] = await Promise.all([
    prisma.feePayment.aggregate({ where: feeWhere, _sum: { amount: true } }),
    prisma.expense.aggregate({ where: expenseWhere, _sum: { amount: true } }),
    prisma.salarySlip.aggregate({ where: salaryWhere, _sum: { netSalary: true, advancePart: true } }),
    prisma.refund.aggregate({ where: refundWhere, _sum: { amount: true } }),
  ])

  const feeItems = await prisma.feePayment.findMany({
    where: feeWhere,
    select: { id: true, amount: true, paymentDate: true, paymentMethod: true },
    take: 1000,
  })
  const namer = await expenseCategoryNamer()
  const expenseItems = (await prisma.expense.findMany({
    where: expenseWhere,
    select: { id: true, title: true, category: true, categoryId: true, amount: true, date: true },
    take: 1000,
  })).map(({ categoryId, ...e }) => { const n = namer({ categoryId, category: e.category }); return { ...e, category: n.en, categoryAr: n.ar } })

  const income = num(feeAgg._sum.amount), refunds = num(refundAgg?._sum.amount), salaries = num(salaryAgg._sum.netSalary) + num(salaryAgg._sum.advancePart), expenses = num(expenseAgg._sum.amount)
  const [{ partnerIncome, partnerCost }, eventIncome] = await Promise.all([partnerTotals(start, end, campusId), eventTotals(start, end, campusId)])
  return {
    income, refunds, expenses, salaries, partnerIncome, partnerCost, eventIncome,
    totalIncome: income - refunds + partnerIncome + eventIncome,
    totalExpenses: expenses + salaries + partnerCost,
    feeItems, expenseItems,
  }
}

/** S1194: what bodies paid for their private events, less what went back. A family's birthday is a normal invoice, counted above. */
export async function eventTotals(start: Date, end: Date, campusId: string | null) {
  const rows = await prisma.eventHostPayment.groupBy({ by: ['direction'], where: { paidAt: { gte: start, lte: end }, ...(campusId ? { host: { event: { campusId } } } : {}) }, _sum: { amount: true } })
  return Math.round(rows.reduce((s, r) => s + (r.direction === 'OUT' ? -1 : 1) * num(r._sum.amount), 0) * 100) / 100
}

/**
 * 16/12 (owner): partner money in the P&L. Each partner statement whose period ends in the range adds what it changes in
 * TechNova's own money beyond the family payments already counted: + money an institution / partner pays us (income),
 * − the partner's share (a cost). Drafts count too (so a month closed before the statement is approved is not missing it);
 * cancelled ones never. A company P&L takes every statement; a place P&L only that place's statements.
 */
export async function partnerTotals(start: Date, end: Date, campusId: string | null) {
  const rows = await prisma.partnerStatement.findMany({
    where: { status: { not: 'CANCELLED' }, periodTo: { gte: start, lte: end }, ...(campusId ? { campusId } : {}) },
    select: { periodBalance: true, facts: true, dealId: true },
  })
  const deals = rows.some((r) => r.dealId) ? await prisma.partnerDeal.findMany({ where: { id: { in: rows.map((r) => r.dealId).filter((x): x is string => !!x) } }, select: { id: true, collector: true } }) : []
  let partnerIncome = 0, partnerCost = 0
  for (const r of rows) {
    const f = (r.facts ?? {}) as { adjustment?: number; collected?: number; technovaHeld?: number }
    const adj = typeof f.adjustment === 'number' ? f.adjustment : dealAdjustment(deals.find((d) => d.id === r.dealId)?.collector ?? 'TECHNOVA', num(r.periodBalance), { collected: num(f.collected), technovaHeld: f.technovaHeld })
    if (adj > 0) partnerIncome += adj
    else partnerCost += -adj
  }
  return { partnerIncome: Math.round(partnerIncome * 100) / 100, partnerCost: Math.round(partnerCost * 100) / 100 }
}
