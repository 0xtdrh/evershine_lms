/**
 * Owner 5/12 — «اعتمد الكشف»: the instructor pay statement of a month becomes his salary slip in one click
 * (the salary expense of that month: P&L counts slips that are not cancelled / rejected), and the statement shows
 * where the slip is: waiting for a second person's approval, paid, and from which cash box (MoneyMovement of the slip).
 * The approval + payment stay the existing two-person step (/api/salaries/authorize; nobody approves their own slip).
 */
import { prisma } from '@/lib/prisma'
import { monthBounds, round2, slipLinesFromStatement } from '@/lib/teachers/pay-statement-calc'
import type { PayStatement } from '@/lib/teachers/pay-statement'
import { dispatchNotification } from '@/lib/notifications/dispatch'
import { teacherSeesOwnSlips } from '@/lib/salaries/settings'

export class StatementSlipError extends Error {
  constructor(public code: 'EMPTY' | 'EXISTS' | 'SCOPED' | 'OPEN_MONTH', message: string) { super(message) }
}

export interface StatementSlip {
  id: string
  status: string // ISSUED | PAID | CANCELLED
  approvalStatus: string // PENDING | APPROVED | REJECTED | LEGACY
  net: number
  paymentDate: string | null
  /** name of the cash box / bank the salary left from; null = not paid yet or no account set for its payment method */
  account: string | null
  /** paid and approved but no money account is set for its payment method yet («not placed») */
  notPlaced: boolean
}

/** English month text used on slips («November 2026»). */
export const slipMonthText = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** The slip of a person for a calendar month (by its period start), if any. */
export async function slipForMonth(userId: string, ym: string): Promise<StatementSlip | null> {
  const b = monthBounds(ym)
  if (!b) return null
  // period start is stored as the 1st of the month (date only); allow a few hours either side for time zones
  const slip = await prisma.salarySlip.findFirst({
    where: { employeeId: userId, isDeleted: false, status: { not: 'CANCELLED' }, salaryPeriodStart: { gte: new Date(b.from.getTime() - 12 * 3_600_000), lt: new Date(b.to.getTime() - 12 * 3_600_000) } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, status: true, approvalStatus: true, netSalary: true, paymentDate: true },
  })
  if (!slip) return null
  const mv = await prisma.moneyMovement.findUnique({ where: { salarySlipId: slip.id }, select: { account: { select: { name: true } } } })
  const paid = slip.status === 'PAID' && ['APPROVED', 'LEGACY'].includes(slip.approvalStatus)
  return {
    id: slip.id, status: slip.status, approvalStatus: slip.approvalStatus, net: Number(slip.netSalary),
    paymentDate: slip.paymentDate ? slip.paymentDate.toISOString() : null,
    account: mv?.account?.name ?? null,
    notPlaced: paid && !!mv && !mv.account,
  }
}

/** Turns a FULL-month statement (no place / group filter) into a PENDING salary slip. */
export async function slipFromStatement(st: PayStatement, by: { id: string; role: string }, today: string): Promise<{ id: string; net: number }> {
  if (st.scope.campusId || st.scope.groupId) throw new StatementSlipError('SCOPED', 'Approve the whole month (clear the place / group filter) · اعتمد الشهر كله (شيل فلتر الفرع / الجروب)')
  if (st.month >= today.slice(0, 7)) throw new StatementSlipError('OPEN_MONTH', 'The month is not finished yet · الشهر لسه مخلصش')
  const lines = slipLinesFromStatement(st.groups, st.general)
  const add = round2(lines.filter((l) => !l.isDeduction).reduce((a, l) => a + l.value, 0))
  const ded = round2(lines.filter((l) => l.isDeduction).reduce((a, l) => a + l.value, 0))
  const net = round2(add - ded)
  if (!lines.length || add <= 0 || net <= 0) throw new StatementSlipError('EMPTY', 'Nothing to pay this month · مفيش أجر في الشهر ده')
  if (await slipForMonth(st.teacher.userId, st.month)) throw new StatementSlipError('EXISTS', 'This month already has a salary slip · الشهر ده ليه قسيمة مرتب بالفعل')
  const b = monthBounds(st.month)!
  const user = await prisma.user.findUnique({ where: { id: st.teacher.userId }, select: { role: true } })
  const teacher = await prisma.teacher.findUnique({ where: { id: st.teacher.id }, select: { designation: true } })
  const instructorsSee = await teacherSeesOwnSlips()
  const monthText = slipMonthText(st.month)
  const slip = await prisma.$transaction(async (tx) => {
    const s = await tx.salarySlip.create({
      data: {
        employeeId: st.teacher.userId, employeeName: st.teacher.name, employeeRole: (user?.role ?? 'TEACHER') as never,
        employeeNumber: st.teacher.employeeId, designation: teacher?.designation ?? 'Instructor', month: monthText,
        salaryPeriodStart: b.from, salaryPeriodEnd: new Date(b.to.getTime() - 86_400_000),
        basicSalary: 0, overtimeAmount: 0, lunchDues: 0, totalAdditions: add, totalDeductions: ded, netSalary: net,
        paymentSource: 'Cash', customFields: lines, notes: `From the pay statement ${st.month} · من كشف الأجر ${st.month}`,
        generatedBy: by.id, issuedById: by.id, issuedAsRole: by.role, approvalStatus: 'PENDING', status: 'ISSUED',
      },
    })
    if (!((user?.role ?? 'TEACHER') === 'TEACHER' && !instructorsSee)) await dispatchNotification({
      userId: st.teacher.userId, title: 'Salary Slip Issued', type: 'SALARY_SLIP_ISSUED', relatedId: s.id, tx,
      message: `Your salary slip for ${monthText} has been issued. Net payable: EGP ${net.toLocaleString()}.`,
      titleAr: 'قسيمة المرتب اتعملت', messageAr: `قسيمة مرتبك عن ${st.month} اتعملت. الصافي: ${net.toLocaleString()} ج.م.`,
    })
    return s
  })
  return { id: slip.id, net }
}
