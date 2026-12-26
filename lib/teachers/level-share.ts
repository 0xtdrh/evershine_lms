/**
 * S2801 (owner 26/12): a family paid the WHOLE LEVEL at once (a package). The instructor's percentage does not come down in the month
 * of the payment: every month of the level brings its own part, to who teaches it, on the full monthly price (the company bears the
 * discount), and only from money really collected. Giving back months nobody taught yet takes nothing from him.
 * The invoice is marked when it is made: LevelInvoiceCover (only new ones: an older month never changes).
 */
import { prisma } from '@/lib/prisma'

const round2 = (n: number) => Math.round(n * 100) / 100

/** What month number `index` (0 = the first) has earned out of the money collected so far: the first months are filled first. Pure. */
export const monthEarned = (collected: number, monthly: number, index: number, months: number) =>
  (index < 0 || index >= months ? 0 : round2(Math.min(monthly, Math.max(0, collected - index * monthly))))

export interface Seat { groupId: string; cycle: number; createdAt: Date }
/** Which month of what he paid is this group? A move to another group of the same month is still the same month. −1 = not covered. Pure. */
export function monthIndex(seats: Seat[], invoiceGroupId: string, groupId: string): number {
  const inOrder = [...seats].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  const from = inOrder.findIndex((s) => s.groupId === invoiceGroupId)
  if (from < 0) return -1
  const cycles = [...new Set(inOrder.slice(from).map((s) => s.cycle))], here = inOrder.slice(from).find((s) => s.groupId === groupId)
  return here ? cycles.indexOf(here.cycle) : -1
}

/** He sat in two groups in the same month (a move): the month is divided by the sessions written for him in each (none written = the group he came to last). Pure. */
export const seatPart = (mine: number, all: number, last: boolean): number => (all > 0 ? mine / all : last ? 1 : 0)

export interface LevelShare { student: { id: string; firstName: string; lastName: string }; startDate: Date; /** what this month of the level has earned before `until` */ at: (until: Date) => number }

/** The invoices of this group that pay a whole level: they are left out of the money of the month they were made in. */
export async function levelInvoices(groupId: string): Promise<string[]> {
  const ids = (await prisma.feeInvoice.findMany({ where: { classSectionId: groupId }, select: { id: true } })).map((i) => i.id)
  return ids.length ? (await prisma.levelInvoiceCover.findMany({ where: { invoiceId: { in: ids } }, select: { invoiceId: true } })).map((c) => c.invoiceId) : []
}

/** The children of this group whose month was paid inside a whole-level invoice. */
export async function levelShares(groupId: string): Promise<LevelShare[]> {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { levelId: true, startDate: true, enrollments: { select: { studentId: true } } } })
  const start = g?.startDate
  if (!g?.levelId || !start || !g.enrollments.length) return []
  const all = await prisma.feeInvoice.findMany({
    where: { levelId: g.levelId, status: { not: 'CANCELLED' }, studentId: { in: g.enrollments.map((e) => e.studentId) } },
    select: { id: true, studentId: true, classSectionId: true, totalAmount: true, createdAt: true, student: { select: { id: true, firstName: true, lastName: true } } },
  })
  const covers = new Map((all.length ? await prisma.levelInvoiceCover.findMany({ where: { invoiceId: { in: all.map((i) => i.id) } } }) : []).map((c) => [c.invoiceId, c]))
  const invoices = all.filter((i) => covers.has(i.id))
  if (!invoices.length) return []
  const ids = invoices.map((i) => i.id)
  const [pays, refunds, seats, records] = await Promise.all([
    prisma.feePayment.findMany({ where: { invoiceId: { in: ids }, status: 'COMPLETED' }, select: { invoiceId: true, amount: true, paymentDate: true } }),
    prisma.refund.findMany({ where: { invoiceId: { in: ids }, status: 'APPROVED', approvedAt: { not: null } }, select: { invoiceId: true, amount: true, approvedAt: true } }),
    prisma.studentEnrollment.findMany({ where: { studentId: { in: invoices.map((i) => i.studentId) }, classSection: { levelId: g.levelId } }, select: { id: true, studentId: true, createdAt: true, classSectionId: true, classSection: { select: { currentCycleNumber: true } } } }),
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { studentId: { in: invoices.map((i) => i.studentId) }, classSection: { levelId: g.levelId } } }, select: { studentEnrollmentId: true, attendanceDate: true } }),
  ])
  return invoices.flatMap((i): LevelShare[] => {
    const his = seats.filter((s) => s.studentId === i.studentId).map((s) => ({ ...s, groupId: s.classSectionId, cycle: s.classSection.currentCycleNumber || 1 }))
    const here = his.find((s) => s.groupId === groupId), months = covers.get(i.id)!.months, monthly = Number(covers.get(i.id)!.monthly), total = Number(i.totalAmount)
    const index = i.classSectionId && here ? monthIndex(his, i.classSectionId, groupId) : -1
    if (!here || index < 0 || index >= months) return []
    const month = his.filter((s) => s.cycle === here.cycle), sameMonth = new Set(month.map((s) => s.id)), last = month.every((s) => s.createdAt <= here.createdAt)
    const at = (until: Date) => {
      if (start >= until) return 0
      const sum = (rows: { invoiceId: string | null; amount: unknown }[]) => rows.filter((r) => r.invoiceId === i.id).reduce((n, r) => n + Number(r.amount), 0)
      const net = sum(pays.filter((p) => p.paymentDate < until)) - sum(refunds.filter((r) => r.approvedAt! < until))
      const collected = total <= 0 ? (i.createdAt < until ? monthly * months : 0) : (net * monthly * months) / total
      const days = records.filter((r) => sameMonth.has(r.studentEnrollmentId) && r.attendanceDate < until)
      return round2(monthEarned(collected, monthly, index, months) * seatPart(days.filter((r) => r.studentEnrollmentId === here.id).length, days.length, last))
    }
    return [{ student: i.student, startDate: start, at }]
  })
}
