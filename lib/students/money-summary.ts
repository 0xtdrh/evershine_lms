/**
 * S2544 (night test 25/12): what a student owes comes from the invoices, always. The columns on Student (totalFeeAmount,
 * paidAmount, dueAmount, feeStatus) are a copy that many writers never touch (a desk booking, instalments, a voided payment…):
 * 43 of 64 test students showed a wrong «left to pay» in their profile, the list and the student's own home page.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { overdueInvoiceWhere } from '@/lib/fees/overdue'

export type FeeStatusKey = 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE'
export interface StudentMoney { totalFeeAmount: number; paidAmount: number; dueAmount: number; feeStatus: FeeStatusKey }
export interface InvoiceLite { status: string; totalAmount: unknown; paidAmount: unknown; dueDate: Date }

const OPEN = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']
const NOT_REAL = ['CANCELLED', 'DRAFT']
const round = (n: number) => Math.round(n * 100) / 100

/** Pure: the summary of one student's invoices. No invoice at all = nothing owed, still «pending» as before. */
export function moneyOf(invoices: InvoiceLite[], today: string): StudentMoney {
  const real = invoices.filter((i) => !NOT_REAL.includes(i.status))
  const open = real.filter((i) => OPEN.includes(i.status))
  const dayStart = new Date(`${today}T00:00:00Z`)
  const sum = (list: InvoiceLite[], pick: (i: InvoiceLite) => number) => round(list.reduce((n, i) => n + pick(i), 0))
  return {
    totalFeeAmount: sum(real, (i) => Number(i.totalAmount)),
    paidAmount: sum(real, (i) => Number(i.paidAmount)),
    dueAmount: sum(open, (i) => Math.max(0, Number(i.totalAmount) - Number(i.paidAmount))),
    feeStatus: open.some((i) => i.dueDate < dayStart) ? 'OVERDUE'
      : open.some((i) => Number(i.paidAmount) > 0) ? 'PARTIALLY_PAID'
      : open.length || !real.length ? 'PENDING' : 'PAID',
  }
}

export async function studentMoney(ids: string[], today = cairoToday()): Promise<Map<string, StudentMoney>> {
  const rows = ids.length
    ? await prisma.feeInvoice.findMany({ where: { studentId: { in: ids }, status: { notIn: NOT_REAL as never } }, select: { studentId: true, status: true, totalAmount: true, paidAmount: true, dueDate: true } })
    : []
  const by = new Map<string, InvoiceLite[]>(ids.map((id) => [id, []]))
  for (const r of rows) by.get(r.studentId)?.push(r)
  return new Map([...by].map(([id, list]) => [id, moneyOf(list, today)]))
}

/** The same rows with the true money in place of the copied columns. */
export async function withStudentMoney<T extends { id: string }>(rows: T[]): Promise<(T & StudentMoney)[]> {
  const money = await studentMoney(rows.map((r) => r.id))
  return rows.map((r) => ({ ...r, ...money.get(r.id)! }))
}

/** Prisma condition on Student for the «fee status» filter and the numbers above the list: the same rule as moneyOf. */
export function feeStatusWhere(status: FeeStatusKey, today = cairoToday()) {
  const late = { feeInvoices: { some: overdueInvoiceWhere(today) } }
  const part = { feeInvoices: { some: { status: { in: OPEN as never[] }, paidAmount: { gt: 0 } } } }
  const open = { feeInvoices: { some: { status: { in: OPEN as never[] } } } }
  const real = { feeInvoices: { some: { status: { notIn: NOT_REAL as never[] } } } }
  if (status === 'OVERDUE') return late
  if (status === 'PARTIALLY_PAID') return { AND: [part, { NOT: late }] }
  if (status === 'PAID') return { AND: [real, { NOT: open }] }
  return { OR: [{ AND: [open, { NOT: late }, { NOT: part }] }, { NOT: real }] }
}
