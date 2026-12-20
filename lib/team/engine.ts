/**
 * Owner 4/12 (S300–S303) — team rankings for the LAST FINISHED Cairo month + the honour board.
 *  Instructors: attendance of their groups, students continuing, parents' rating, session faces, hours to grade (lower is
 *               better), session reports with a personal note, level of their students (education stats).
 *  Staff (ranked inside their own role): first call on time (CRM), hours to the first call, bookings made, money collected,
 *               tasks done on time.
 *  Branches: students continuing, income growth, rating, attendance, % excellent students, level of students.
 *  Honour board: employee of the month (task points, lib/work) + best instructor + best branch.
 * Management (team_rankings:read) sees everything; anyone else on the staff sees only their own place. Pure maths: rules.ts.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday, cairoMonthStart } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import { ALL_PLACES } from '@/lib/places/rules'
import { performanceTable } from '@/lib/teachers/performance'
import { educationStats } from '@/lib/education/engine'
import { businessGrowth } from '@/lib/business/engine'
import { doneOnTime } from '@/lib/work/report-rules'
import { leaderboard, selfGiven, taskPoints } from '@/lib/work/more-rules'
import { staffNames } from '@/lib/contacts/contact-log'
import { best, lastFinishedMonth, ownView, rankTeam, type Metric, type Ranked, type Subject } from './rules'

type Who = { id: string; role: string }

export const TEACHER_METRICS: Metric[] = [
  { key: 'attendance', dir: 'HIGH', en: 'Attendance of his groups', ar: 'حضور جروباته', unit: '%' },
  { key: 'continuing', dir: 'HIGH', en: 'Students continuing', ar: 'استمرار طلابه', unit: '%' },
  { key: 'parents', dir: 'HIGH', en: 'Parents rating', ar: 'تقييم الأهالي', unit: '/5' },
  { key: 'events', dir: 'HIGH', en: 'Events rating', ar: 'تقييم الفعاليات', unit: '/5' },
  { key: 'faces', dir: 'HIGH', en: 'Session faces', ar: 'وشوش الحصة', unit: '' },
  { key: 'gradeHours', dir: 'LOW', en: 'Hours to grade', ar: 'ساعات التصحيح', unit: 'h' },
  { key: 'reportNotes', dir: 'HIGH', en: 'Reports with a personal note', ar: 'تقارير فيها ملاحظة شخصية', unit: '%' },
  { key: 'studentLevel', dir: 'HIGH', en: 'Level of his students', ar: 'مستوى طلابه', unit: '' },
]
export const STAFF_METRICS: Metric[] = [
  { key: 'firstOnTime', dir: 'HIGH', en: 'First call on time', ar: 'أول اتصال في معاده', unit: '%' },
  { key: 'firstHours', dir: 'LOW', en: 'Hours to the first call', ar: 'ساعات لأول اتصال', unit: 'h' },
  { key: 'bookings', dir: 'HIGH', en: 'Bookings made', ar: 'حجوزات سجّلها', unit: '' },
  { key: 'collected', dir: 'HIGH', en: 'Money collected', ar: 'التحصيل', unit: '' },
  { key: 'tasksOnTime', dir: 'HIGH', en: 'Tasks on time', ar: 'المهام في معادها', unit: '%' },
]
export const BRANCH_METRICS: Metric[] = [
  { key: 'continuing', dir: 'HIGH', en: 'Students continuing', ar: 'الاستمرار', unit: '%' },
  { key: 'growth', dir: 'HIGH', en: 'Income growth', ar: 'النمو', unit: '%' },
  { key: 'rating', dir: 'HIGH', en: 'Satisfaction', ar: 'الرضا', unit: '/5' },
  { key: 'attendance', dir: 'HIGH', en: 'Attendance', ar: 'الحضور', unit: '%' },
  { key: 'excellent', dir: 'HIGH', en: 'Excellent students', ar: 'نسبة المتميزين', unit: '%' },
  { key: 'studentLevel', dir: 'HIGH', en: 'Level of students', ar: 'مستوى الطلاب', unit: '' },
]

const STAFF_ROLES = ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING']
const PORTAL = ['PARENT', 'STUDENT', 'GUARDIAN']

export function monthRange(ym: string) {
  const from = cairoMonthStart(ym)
  const [y, m] = ym.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
  return { from, to: new Date(cairoMonthStart(next).getTime() - 1) }
}

const r1 = (n: number) => Math.round(n * 10) / 10

async function instructors(from: Date, to: Date) {
  const [perf, edu] = await Promise.all([
    performanceTable(null, from, to),
    educationStats({ id: 'team-rankings', role: 'SUPER_ADMIN' }, {}, ALL_PLACES),
  ])
  const level = new Map(edu.byTeacher.map((t) => [t.id, t.avg]))
  const teachers = await prisma.teacher.findMany({ where: { id: { in: perf.map((p) => p.teacher.id).concat('-') } }, select: { id: true, userId: true } })
  const userOf = new Map(teachers.map((t) => [t.id, t.userId]))
  const rows: (Subject & { userId: string | null })[] = perf.filter((p) => p.groups.total > 0).map((p) => ({
    id: p.teacher.id, userId: userOf.get(p.teacher.id) ?? null, name: p.teacher.name, campus: p.teacher.campus,
    values: {
      attendance: p.attendance.records ? p.attendance.pct : null,
      continuing: p.renewal.answered ? p.renewal.pct : null,
      parents: p.ratings.parentsOnInstructor.count ? p.ratings.parentsOnInstructor.average : null,
      events: p.ratings.events.count ? p.ratings.events.average : null,
      faces: p.ratings.sessionFaces.count ? p.ratings.sessionFaces.average : null,
      gradeHours: p.grading.gradedInPeriod ? p.grading.averageHours : null,
      reportNotes: p.reports.total ? p.reports.withPersonalNote : null,
      studentLevel: level.get(p.teacher.id) ?? null,
    },
  }))
  return rankTeam(rows, TEACHER_METRICS).map((r) => ({ ...r, userId: (r as Subject & { userId?: string | null }).userId ?? null }))
}

async function staff(from: Date, to: Date) {
  const users = await prisma.user.findMany({ where: { role: { in: STAFF_ROLES as never[] }, isActive: true }, select: { id: true, role: true } })
  const names = await staffNames(users.map((u) => u.id))
  const ids = users.map((u) => u.id).concat('-')
  const range = { gte: from, lte: to }
  const [crm, bookings, pays, tasks] = await Promise.all([
    prisma.crmContact.findMany({ where: { ownerId: { in: ids }, firstDueAt: range }, select: { ownerId: true, firstDueAt: true, firstContactAt: true, createdAt: true } }),
    prisma.courseBooking.groupBy({ by: ['createdById'], where: { createdById: { in: ids }, createdAt: range }, _count: { _all: true } }),
    prisma.feePayment.groupBy({ by: ['receivedBy'], where: { status: 'COMPLETED', receivedBy: { in: ids }, paymentDate: range }, _sum: { amount: true } }),
    prisma.workTask.findMany({ where: { assigneeId: { in: ids }, status: 'DONE', doneAt: range }, select: { assigneeId: true, createdById: true, autoKind: true, status: true, doneAt: true, deadlineAt: true, dueDate: true } }).then((r) => r.filter((t) => !selfGiven(t))),
  ])
  const byRole = new Map<string, (Subject & { role: string })[]>()
  for (const u of users) {
    const mine = crm.filter((c) => c.ownerId === u.id)
    const called = mine.filter((c) => c.firstContactAt)
    const onTime = mine.filter((c) => c.firstContactAt && c.firstDueAt && c.firstContactAt <= c.firstDueAt).length
    const t = tasks.filter((x) => x.assigneeId === u.id).map((x) => doneOnTime(x as never)).filter((x) => x !== null)
    const b = bookings.find((x) => x.createdById === u.id)?._count._all ?? 0
    const money = Number(pays.find((x) => x.receivedBy === u.id)?._sum.amount ?? 0)
    const values = {
      firstOnTime: mine.length ? Math.round((onTime / mine.length) * 100) : null,
      firstHours: called.length ? r1(called.reduce((a, c) => a + (c.firstContactAt!.getTime() - c.createdAt.getTime()) / 3_600_000, 0) / called.length) : null,
      bookings: b || null,
      collected: money || null,
      tasksOnTime: t.length ? Math.round((t.filter(Boolean).length / t.length) * 100) : null,
    }
    const list = byRole.get(u.role) ?? []
    list.push({ id: u.id, role: u.role, name: names.get(u.id) ?? '—', values })
    byRole.set(u.role, list)
  }
  return [...byRole.entries()].map(([role, rows]) => ({ role, rows: rankTeam(rows, STAFF_METRICS) }))
}

async function branches() {
  const [g, edu] = await Promise.all([
    businessGrowth({ id: 'team-rankings', role: 'SUPER_ADMIN' }, ALL_PLACES, { months: 3 }),
    educationStats({ id: 'team-rankings', role: 'SUPER_ADMIN' }, {}, ALL_PLACES),
  ])
  const e = new Map(edu.byCampus.map((c) => [c.id, c]))
  const rows: Subject[] = (g.comparisons.campus as { id: string; name: string; continuation: number | null; incomeChange: number | null; rating: number | null; attendancePct: number | null }[]).map((c) => ({
    id: c.id, name: c.name,
    values: { continuing: c.continuation, growth: c.incomeChange, rating: c.rating, attendance: c.attendancePct, excellent: e.get(c.id)?.pctExcellent ?? null, studentLevel: e.get(c.id)?.avg ?? null },
  }))
  return rankTeam(rows, BRANCH_METRICS)
}

async function employeeOfMonth(from: Date, to: Date) {
  const done = await prisma.workTask.findMany({ where: { status: 'DONE', doneAt: { gte: from, lte: to } }, select: { assigneeId: true, createdById: true, status: true, dueDate: true, doneAt: true, deadlineAt: true, autoKind: true, priority: true } })
  const top = leaderboard(done.map((t) => ({ assigneeId: t.assigneeId, points: taskPoints({ onTime: doneOnTime(t as never), priority: t.priority, autoKind: t.autoKind, assigneeId: t.assigneeId, createdById: t.createdById }) })), 1)[0]
  if (!top) return null
  const names = await staffNames([top.id])
  return { id: top.id, name: names.get(top.id) ?? '—', points: top.points }
}

const strip = (r: Ranked | null) => (r ? { id: r.id, name: r.name, campus: r.campus ?? null, score: r.score } : null)

/** The page: full lists for management, own place for everyone else on the staff. */
export async function teamRankings(user: Who, ym?: string | null) {
  if (PORTAL.includes(user.role)) return null
  const month = ym && /^\d{4}-\d{2}$/.test(ym) && ym < cairoToday().slice(0, 7) ? ym : lastFinishedMonth(cairoToday())
  const { from, to } = monthRange(month)
  const full = checkPermission(user.role as never, 'team_rankings', 'read')
  const [ins, stf, br, emp] = await Promise.all([instructors(from, to), staff(from, to), full ? branches() : Promise.resolve([] as Ranked[]), employeeOfMonth(from, to)])
  const honour = { month, employee: emp, instructor: strip(best(ins)), branch: full ? strip(best(br)) : null }
  if (full) return { month, full: true as const, honour, instructors: ins, staff: stf, branches: br, metrics: { instructors: TEACHER_METRICS, staff: STAFF_METRICS, branches: BRANCH_METRICS } }
  // anyone else: their own place only (an instructor among instructors, staff among their own role)
  const mineT = ownView(ins, ins.find((r) => (r as Ranked & { userId?: string | null }).userId === user.id)?.id ?? null)
  const roleRows = stf.find((x) => x.role === user.role)?.rows ?? []
  const mineS = ownView(roleRows, user.id)
  return { month, full: false as const, honour, mine: user.role === 'TEACHER' ? { kind: 'INSTRUCTOR', ...mineT } : { kind: 'STAFF', ...mineS }, metrics: { instructors: TEACHER_METRICS, staff: STAFF_METRICS } }
}
