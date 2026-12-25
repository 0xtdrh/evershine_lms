/** S2681: the parts of one employee page — pay, time, work. The person sees his own («my file»), the office sees its people. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import { canSeeUser, type Who } from '@/lib/places/server'
import { deputyList } from '@/lib/approvals/engine'
import { balances } from '@/lib/leaves/balance'
import { cleanPieces } from '@/lib/payroll/engine'
import { inHands } from './leaving'
import { STAFF_ROLES } from './rules'
import { StaffError } from './engine'

export const PARTS = ['pay', 'time', 'work'] as const
export type Part = (typeof PARTS)[number]
const ymd = (d: Date) => d.toISOString().slice(0, 10), num = (v: unknown) => Number(v ?? 0)

/** `id` «me» = the signed-in person. */
export async function staffPart(viewer: Who & { role: string }, rawId: string, part: Part) {
  const self = rawId === 'me' || rawId === viewer.id, id = self ? viewer.id : rawId
  const can = (r: string, a: string) => checkPermission(viewer.role as never, r as never, a as never)
  if (!(STAFF_ROLES as readonly string[]).includes(self ? viewer.role : 'ADMIN')) throw new StaffError('FORBIDDEN', 'For the team only · للموظفين بس', 403)
  if (!self) {
    const u = await prisma.user.findUnique({ where: { id }, select: { role: true } })
    if (!u || !(STAFF_ROLES as readonly string[]).includes(u.role) || !can('users', 'read') || (u.role === 'SUPER_ADMIN' && viewer.role !== 'SUPER_ADMIN') || !(await canSeeUser(viewer, id))) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
    if (part === 'pay' && !can('salaries', 'read')) throw new StaffError('FORBIDDEN', 'Pay is for who handles salaries · الأجر للي ماسك المرتبات بس', 403)
  }
  const teacher = await prisma.teacher.findUnique({ where: { userId: id }, select: { id: true } })
  if (part === 'pay') {
    const [deals, advances, slips, partners, places] = await Promise.all([
      prisma.payDeal.findMany({ where: { userId: id, status: self ? 'APPROVED' : { in: ['APPROVED', 'PENDING'] } }, orderBy: { fromDate: 'desc' }, take: 10 }),
      prisma.staffAdvance.findMany({ where: { userId: id, status: { in: ['APPROVED', 'PENDING'] } }, orderBy: { createdAt: 'desc' }, take: 10 }),
      prisma.salarySlip.findMany({ where: { employeeId: id, isDeleted: false, ...(self && { approvalStatus: 'APPROVED' }) }, orderBy: { salaryPeriodStart: 'desc' }, take: 12, select: { id: true, month: true, netSalary: true, status: true, approvalStatus: true } }),
      prisma.partner.findMany({ select: { id: true, name: true } }), prisma.campus.findMany({ select: { id: true, name: true, partnerId: true } }),
    ])
    return {
      teacherId: teacher?.id ?? null, places, partners,
      deals: deals.map((d) => ({ id: d.id, fromDate: d.fromDate, toDate: d.toDate, pieces: cleanPieces(d.pieces), note: self ? null : d.note, status: d.status })),
      advances: advances.map((a) => ({ id: a.id, amount: num(a.amount), months: a.months, startYm: a.startYm, status: a.status })),
      slips: slips.map((s) => ({ id: s.id, month: s.month, net: num(s.netSalary), status: s.approvalStatus === 'PENDING' ? 'WAITING' : s.status })),
    }
  }
  if (part === 'time') {
    const year = cairoToday().slice(0, 4), why = self || can('leaves', 'approve')
    const [bal, leaves, absences, deputies] = await Promise.all([
      balances([id], year),
      prisma.leaveRequest.findMany({ where: { applicantId: id, onBehalfOfStudentId: null }, orderBy: { startDate: 'desc' }, take: 20, select: { id: true, leaveType: true, startDate: true, endDate: true, status: true, reason: true } }),
      teacher ? prisma.teacherAbsence.findMany({ where: { teacherId: teacher.id, NOT: { id: { startsWith: 'lv-' } } }, orderBy: { date: 'desc' }, take: 20, select: { id: true, date: true, scope: true, status: true } }) : [],
      deputyList(viewer, id),
    ])
    return {
      balance: bal.get(id)!, teacherId: teacher?.id ?? null, deputies,
      leaves: leaves.map((l) => ({ id: l.id, type: why ? l.leaveType : null, from: ymd(l.startDate), to: ymd(l.endDate), status: l.status, reason: why ? l.reason : null })),
      absences: absences.map((a) => ({ id: a.id, date: ymd(a.date), oneSession: a.scope !== 'FULL_DAY', status: a.status })),
    }
  }
  const visits = teacher && (self || can('education_stats', 'read')) ? await (await import('@/lib/quality/engine')).sharedVisits(teacher.id) : []
  const goals = self || can('team_rankings', 'read') ? (await (await import('./goals')).goalsBoard(viewer, cairoToday().slice(0, 7), id))[0]?.goals ?? [] : []
  const [tasks, late, done, hands, contacts, groups] = await Promise.all([
    prisma.workTask.findMany({ where: { assigneeId: id, status: { not: 'DONE' } }, orderBy: [{ dueDate: 'asc' }], take: 15, select: { id: true, title: true, dueDate: true, status: true, priority: true } }),
    prisma.workTask.count({ where: { assigneeId: id, status: { not: 'DONE' }, dueDate: { lt: cairoToday() } } }),
    prisma.workTask.count({ where: { assigneeId: id, status: 'DONE', doneAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } }),
    inHands(id, teacher?.id ?? null),
    prisma.crmContact.count({ where: { ownerId: id } }),
    teacher ? prisma.classSection.findMany({ where: { status: 'ACTIVE', isActive: true, subjectOfferings: { some: { teacherId: teacher.id } } }, select: { id: true, className: true, sectionName: true }, take: 50 }) : [],
  ])
  return { visits, goals, tasks, late, done, kits: hands.kits, covers: hands.covers, complaints: hands.complaints, contacts, groups: groups.map((g) => ({ id: g.id, label: `${g.className} ${g.sectionName}`.trim() })) }
}
