/**
 * Batch B (owner 5/12, c02) — reception mode for the front desk: ONE search (mobile, name, registration number, card / QR)
 * → each child with the next session, today's attendance, what is due and the wallet; big buttons on the page.
 * Always inside the person's places (studentWhere). At most 12 children per search.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { requestPlaces, type Who } from '@/lib/places/server'
import { studentWhere } from '@/lib/places/rules'
import { readQuery } from './rules'
import { canonicalPhone } from '@/lib/accounts/engine'

const OPEN = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']
const r2 = (n: number) => Math.round(n * 100) / 100

export async function receptionSearch(user: Who, raw: string) {
  const q = readQuery(raw)
  if (q.value.length < 2) return { query: q, children: [] }
  const places = await requestPlaces(user)
  let where: Record<string, unknown>
  if (q.kind === 'CARD') where = { idCardQRCode: q.value }
  else if (q.kind === 'REG') where = { registrationNumber: q.value }
  else if (q.kind === 'PHONE') {
    const p = canonicalPhone(q.value) ?? q.value
    where = { guardians: { some: { phoneNumber: { in: [p, q.value] } } } }
  } else {
    const parts = q.value.split(/\s+/).filter(Boolean).slice(0, 3)
    where = { AND: parts.map((w) => ({ OR: [{ firstName: { contains: w } }, { lastName: { contains: w } }] })) }
  }
  const students = await prisma.student.findMany({
    where: { AND: [studentWhere(places), where, { isActive: true }] },
    select: { id: true, firstName: true, lastName: true, registrationNumber: true, profilePicture: true, guardians: { where: { isActive: true }, select: { id: true, firstName: true, lastName: true, phoneNumber: true }, take: 2 } },
    take: 12,
    orderBy: { firstName: 'asc' },
  }) as unknown as { id: string; firstName: string; lastName: string; registrationNumber: string | null; profilePicture: string | null; guardians: { id: string; firstName: string | null; lastName: string | null; phoneNumber: string }[] }[]
  if (!students.length) return { query: q, children: [] }
  const ids = students.map((s) => s.id)
  const today = cairoToday()
  const day = new Date(`${today}T00:00:00Z`)
  const [invoices, attendance] = await Promise.all([
    prisma.feeInvoice.findMany({ where: { studentId: { in: ids }, status: { in: OPEN as never[] } }, select: { studentId: true, totalAmount: true, paidAmount: true, dueDate: true } }),
    prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: day, studentEnrollment: { studentId: { in: ids } } } as never, select: { status: true, studentEnrollment: { select: { studentId: true, classSectionId: true, classSection: { select: { className: true } } } } } }) as unknown as Promise<{ status: string; studentEnrollment: { studentId: string; classSectionId: string; classSection: { className: string } | null } }[]>,
  ])
  const { studentUpcomingSessions } = await import('@/lib/schedule/student-upcoming')
  const { walletBalance } = await import('@/lib/refunds/engine')
  const children = []
  for (const s of students) {
    const up = await studentUpcomingSessions(s.id, { days: 14, limit: 3 }).catch(() => null)
    const next = up?.sessions.find((x) => x.status !== 'CANCELLED' && (x.date > today || x.status === 'SCHEDULED' || x.status === 'MISSING')) ?? null
    const mine = invoices.filter((i) => i.studentId === s.id)
    const due = r2(mine.reduce((a, i) => a + Number(i.totalAmount) - Number(i.paidAmount), 0))
    const late = r2(mine.filter((i) => i.dueDate < day).reduce((a, i) => a + Number(i.totalAmount) - Number(i.paidAmount), 0))
    children.push({
      id: s.id, name: `${s.firstName} ${s.lastName}`.trim(), reg: s.registrationNumber, photo: s.profilePicture,
      parent: s.guardians[0] ? { id: s.guardians[0].id, name: `${s.guardians[0].firstName ?? ''} ${s.guardians[0].lastName ?? ''}`.trim(), phone: s.guardians[0].phoneNumber } : null,
      next: next ? { groupId: next.groupId, group: next.group, date: next.date, time: next.time, mode: next.mode } : null,
      today: attendance.filter((a) => a.studentEnrollment.studentId === s.id).map((a) => ({ groupId: a.studentEnrollment.classSectionId, group: a.studentEnrollment.classSection?.className ?? '', status: a.status })),
      todaySessions: (up?.sessions ?? []).filter((x) => x.date === today && x.status !== 'CANCELLED').map((x) => ({ groupId: x.groupId, group: x.group, time: x.time })),
      due, late, wallet: r2(await walletBalance(s.id).catch(() => 0)),
    })
  }
  return { query: q, children }
}
