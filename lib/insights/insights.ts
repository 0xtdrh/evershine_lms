/**
 * Phase C: the numbers each role sees first on the dashboard, and the managers'
 * morning summary (docs/design-phase-c.md). Branch-scoped when campusId is set.
 * Server-only.
 */

import { PENDING_PROOF } from '@/lib/fees/pending-proof'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { waitingCount } from '@/lib/waiting/count'
import { cairoYmd, ymdKey, addDays } from '@/lib/dates/cairo'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { prepaidTotal } from '@/lib/wallet/engine'
import { birthdayPeople } from '@/lib/birthdays/birthdays'

export interface Metric { key: string; label: string; labelAr?: string; value: number | string; /** money in Arabic («800 ج.م»); left out = the same value in both languages */ valueAr?: string; hint?: string; hintAr?: string; href?: string; tone?: 'good' | 'warn' | 'bad' }

const num = (v: unknown) => Number(v ?? 0)
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} EGP`
const moneyAr = (n: number) => `${Math.round(n).toLocaleString('en-US')} ج.م`

function periods() {
  const t = cairoYmd()
  const today = new Date(`${ymdKey(t)}T00:00:00.000Z`)
  const monthStart = new Date(Date.UTC(t.y, t.m - 1, 1))
  const yesterday = ymdKey(addDays(t, -1))
  return { t, today, todayKey: ymdKey(t), monthStart, yesterday }
}

const studentFilter = (campusId?: string | null) => (campusId ? { student: { campusId } } : {})
const campusStudentIds = async (campusId: string) => (await prisma.student.findMany({ where: { campusId }, select: { id: true } })).map((x) => x.id)

/** Sessions today + sessions yesterday with no attendance (optionally only some groups). */
export async function sessionCounts(campusId?: string | null, groupIds?: string[]) {
  const p = periods()
  const groups = await occurrencesFor(groupIds ? { groupIds } : { campusId }, p.yesterday, p.todayKey)
  let today = 0
  let missingYesterday = 0
  for (const g of groups) for (const o of g.occurrences) {
    if (o.date === p.todayKey && ['SCHEDULED', 'HELD', 'NOT_STARTED'].includes(o.status)) today++
    if (o.date === p.yesterday && o.status === 'MISSING') missingYesterday++
  }
  return { today, missingYesterday }
}

async function overdue(campusId?: string | null) {
  const p = periods()
  const rows = await prisma.feeInvoice.findMany({
    where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: p.today }, ...studentFilter(campusId) },
    select: { totalAmount: true, paidAmount: true },
  })
  return { count: rows.length, amount: rows.reduce((a, r) => a + num(r.totalAmount) - num(r.paidAmount), 0) }
}

async function waitingItems(campusId?: string | null) {
  // final test 14/11: WalletTopUp / WalletWithdrawal have no `student` relation — a branch dashboard crashed with
  // "Unknown argument student"; filter by the branch's student ids instead.
  const byStudentId = campusId ? { studentId: { in: (await prisma.student.findMany({ where: { campusId }, select: { id: true } })).map((x) => x.id) } } : {}
  const [topups, proofs, excuses, withdrawals] = await Promise.all([
    prisma.walletTopUp.count({ where: { status: 'PENDING', ...byStudentId } }),
    prisma.feeInvoice.count({ where: { ...PENDING_PROOF, ...studentFilter(campusId) } }),
    prisma.absenceExcuse.count({ where: { status: 'PENDING', ...(campusId && { classSectionId: { in: (await prisma.classSection.findMany({ where: { campusId }, select: { id: true } })).map((g) => g.id) } }) } }),
    prisma.walletWithdrawal.count({ where: { status: 'PENDING', ...byStudentId } }),
  ])
  return { topups, proofs, excuses, withdrawals }
}

export async function managerMetrics(campusId?: string | null): Promise<Metric[]> {
  const p = periods()
  const [payments, refunds, invoices, active, newStudents, renewals, od, prepaid, sessions, waiting] = await Promise.all([
    prisma.feePayment.aggregate({ where: { status: 'COMPLETED', paymentDate: { gte: p.monthStart }, ...studentFilter(campusId) }, _sum: { amount: true } }),
    // Refund has no relation to Student (only studentId): a branch's refunds = refunds of its students (live test 21/11: 'Unknown argument student')
    prisma.refund.aggregate({ where: { status: 'APPROVED', approvedAt: { gte: p.monthStart }, ...(campusId ? { studentId: { in: await campusStudentIds(campusId) } } : {}) }, _sum: { amount: true } }),
    prisma.feeInvoice.aggregate({ where: { createdAt: { gte: p.monthStart }, status: { not: 'CANCELLED' }, ...studentFilter(campusId) }, _sum: { totalAmount: true, paidAmount: true } }),
    prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', classSection: { status: 'ACTIVE', levelId: { not: null }, ...(campusId && { campusId }) } }, select: { studentId: true }, distinct: ['studentId'] }),
    prisma.student.count({ where: { createdAt: { gte: p.monthStart }, ...(campusId && { campusId }) } }),
    prisma.renewalRequest.groupBy({ by: ['status'], where: { createdAt: { gte: new Date(Date.now() - 60 * 86_400_000) }, ...(campusId && { classSectionId: { in: (await prisma.classSection.findMany({ where: { campusId }, select: { id: true } })).map((g) => g.id) } }) }, _count: { _all: true } }),
    overdue(campusId),
    prepaidTotal(campusId),
    sessionCounts(campusId),
    waitingItems(campusId),
  ])
  const income = num(payments._sum.amount) - num(refunds._sum.amount)
  const invoiced = num(invoices._sum.totalAmount)
  const collected = num(invoices._sum.paidAmount)
  const yes = renewals.find((r) => r.status === 'YES')?._count._all ?? 0
  const no = renewals.find((r) => r.status === 'NO')?._count._all ?? 0
  const renewalPct = yes + no ? Math.round((yes / (yes + no)) * 100) : null
  const collectionPct = invoiced ? Math.round((collected / invoiced) * 100) : null
  const waitingTotal = waiting.topups + waiting.proofs + waiting.excuses + waiting.withdrawals
  return [
    { key: 'income', label: 'Income this month', labelAr: 'دخل الشهر', value: money(income), valueAr: moneyAr(income), hint: 'payments − approved refunds', hintAr: 'المدفوعات − الاسترداد', href: '/dashboard/accountant/reports' },
    { key: 'collection', label: 'Collected of this month\'s invoices', labelAr: 'المحصّل من فواتير الشهر', value: collectionPct == null ? '—' : `${collectionPct}%`, hint: `${money(collected)} of ${money(invoiced)}`, hintAr: `${moneyAr(collected)} من ${moneyAr(invoiced)}`, tone: collectionPct == null ? undefined : collectionPct >= 80 ? 'good' : collectionPct >= 50 ? 'warn' : 'bad', href: '/dashboard/fees' },
    { key: 'students', label: 'Active students', labelAr: 'الطلاب النشطين', value: active.length, hint: `${newStudents} new this month`, hintAr: `${newStudents} جديد الشهر ده`, href: '/dashboard/students' },
    { key: 'renewal', label: 'Renewal (last 60 days)', labelAr: 'التجديد (آخر 60 يوم)', value: renewalPct == null ? '—' : `${renewalPct}%`, hint: `${yes} continuing · ${no} not`, hintAr: `${yes} مكمّلين · ${no} لأ`, tone: renewalPct == null ? undefined : renewalPct >= 80 ? 'good' : renewalPct >= 60 ? 'warn' : 'bad', href: '/dashboard/renewals' },
    { key: 'overdue', label: 'Overdue invoices', labelAr: 'فواتير متأخرة', value: od.count, hint: money(od.amount), hintAr: moneyAr(od.amount), tone: od.count ? 'warn' : 'good', href: '/dashboard/fees' },
    { key: 'prepaid', label: 'Prepaid in wallets', labelAr: 'رصيد المحافظ', value: money(prepaid), valueAr: moneyAr(prepaid), href: '/dashboard/wallet' },
    { key: 'sessions', label: 'Sessions today', labelAr: 'حصص النهارده', value: sessions.today, hint: sessions.missingYesterday ? `${sessions.missingYesterday} without attendance yesterday` : 'all of yesterday recorded', hintAr: sessions.missingYesterday ? `${sessions.missingYesterday} من غير حضور امبارح` : 'حضور امبارح كله متسجل', tone: sessions.missingYesterday ? 'warn' : 'good', href: '/dashboard/schedule' },
    { key: 'waiting', label: 'Waiting for you', labelAr: 'مستنياك', value: waitingTotal, hint: `${waiting.proofs + waiting.topups} receipts · ${waiting.excuses} excuses · ${waiting.withdrawals} withdrawals`, hintAr: `${waiting.proofs + waiting.topups} إيصال · ${arCount(waiting.excuses, AR_NOUN.excuse)} · ${waiting.withdrawals} سحب`, tone: waitingTotal ? 'warn' : 'good' },
  ]
}

export async function accountantMetrics(campusId?: string | null): Promise<Metric[]> {
  const p = periods()
  const [todayPay, monthPay, od, prepaid, waiting] = await Promise.all([
    prisma.feePayment.aggregate({ where: { status: 'COMPLETED', paymentDate: { gte: p.today }, ...studentFilter(campusId) }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.feePayment.aggregate({ where: { status: 'COMPLETED', paymentDate: { gte: p.monthStart }, ...studentFilter(campusId) }, _sum: { amount: true } }),
    overdue(campusId),
    prepaidTotal(campusId),
    waitingItems(campusId),
  ])
  return [
    { key: 'today', label: 'Collected today', labelAr: 'المحصّل النهارده', value: money(num(todayPay._sum.amount)), valueAr: moneyAr(num(todayPay._sum.amount)), hint: `${todayPay._count._all} payments`, hintAr: `${todayPay._count._all} دفعة` },
    { key: 'month', label: 'Collected this month', labelAr: 'المحصّل الشهر ده', value: money(num(monthPay._sum.amount)), valueAr: moneyAr(num(monthPay._sum.amount)) },
    { key: 'overdue', label: 'Overdue invoices', labelAr: 'فواتير متأخرة', value: od.count, hint: money(od.amount), hintAr: moneyAr(od.amount), tone: od.count ? 'warn' : 'good', href: '/dashboard/fees' },
    { key: 'receipts', label: 'Receipts to check', labelAr: 'إيصالات للمراجعة', value: waiting.proofs + waiting.topups, tone: waiting.proofs + waiting.topups ? 'warn' : 'good', href: '/dashboard/wallet' },
    { key: 'withdrawals', label: 'Withdrawals waiting', labelAr: 'طلبات سحب مستنية', value: waiting.withdrawals, tone: waiting.withdrawals ? 'warn' : 'good', href: '/dashboard/wallet' },
    { key: 'prepaid', label: 'Prepaid in wallets', labelAr: 'رصيد المحافظ', value: money(prepaid), valueAr: moneyAr(prepaid), href: '/dashboard/wallet' },
  ]
}

export async function secretaryMetrics(campusId?: string | null): Promise<Metric[]> {
  const p = periods()
  const endOfToday = new Date(p.today.getTime() + 86_400_000)
  const [followUps, od, waiting, waitList, birthdays, sessions] = await Promise.all([
    prisma.contactLog.count({ where: { followUpAt: { lt: endOfToday }, followUpDoneAt: null, ...(campusId && { campusId }) } }),
    overdue(campusId),
    waitingItems(campusId),
    waitingCount(campusId ? { campusId } : {}),
    birthdayPeople({ days: 0, kinds: ['STUDENT'], campusId }),
    sessionCounts(campusId),
  ])
  return [
    { key: 'followups', label: 'Parents to call today', labelAr: 'أولياء أمور تكلّمهم النهارده', value: followUps, tone: followUps ? 'warn' : 'good', href: '/dashboard/follow-ups' },
    { key: 'overdue', label: 'Overdue invoices', labelAr: 'فواتير متأخرة', value: od.count, hint: money(od.amount), hintAr: moneyAr(od.amount), tone: od.count ? 'warn' : 'good', href: '/dashboard/fees' },
    { key: 'excuses', label: 'Excuses to review', labelAr: 'أعذار للمراجعة', value: waiting.excuses, tone: waiting.excuses ? 'warn' : 'good', href: '/dashboard/absence-excuses' },
    { key: 'waitlist', label: 'On the waiting list', labelAr: 'في قايمة الانتظار', value: waitList, href: '/dashboard/waiting-list' },
    { key: 'birthdays', label: 'Student birthdays today', labelAr: 'أعياد ميلاد النهارده', value: birthdays.length, href: '/dashboard/birthdays' },
    { key: 'sessions', label: 'Sessions today', labelAr: 'حصص النهارده', value: sessions.today, hint: sessions.missingYesterday ? `${sessions.missingYesterday} without attendance yesterday` : undefined, hintAr: sessions.missingYesterday ? `${sessions.missingYesterday} من غير حضور امبارح` : undefined, tone: sessions.missingYesterday ? 'warn' : undefined, href: '/dashboard/schedule' },
  ]
}

export async function teacherMetrics(teacherId: string, groupIds: string[]): Promise<Metric[]> {
  const since = new Date(Date.now() - 30 * 86_400_000)
  const [sessions, records] = await Promise.all([
    groupIds.length ? sessionCounts(null, groupIds) : Promise.resolve({ today: 0, missingYesterday: 0 }),
    prisma.enrollmentAttendanceRecord.groupBy({ by: ['status'], where: { attendanceDate: { gte: since }, studentEnrollment: { classSectionId: { in: groupIds } } }, _count: { _all: true } }),
  ])
  const c = (s: string) => records.find((r) => r.status === s)?._count._all ?? 0
  const total = c('PRESENT') + c('LATE') + c('ABSENT') + c('EXCUSED')
  const pct = total ? Math.round(((c('PRESENT') + c('LATE')) / total) * 100) : null
  void teacherId
  return [
    { key: 'sessions', label: 'Your sessions today', labelAr: 'حصصك النهارده', value: sessions.today, href: '/dashboard/schedule' },
    { key: 'missing', label: 'Attendance not recorded (yesterday)', labelAr: 'حضور مش متسجل (امبارح)', value: sessions.missingYesterday, tone: sessions.missingYesterday ? 'bad' : 'good', href: '/dashboard/teacher/attendance' },
    { key: 'attendance', label: 'Attendance in your groups (30 days)', labelAr: 'الحضور في جروباتك (30 يوم)', value: pct == null ? '—' : `${pct}%`, tone: pct == null ? undefined : pct >= 85 ? 'good' : pct >= 70 ? 'warn' : 'bad' },
    { key: 'groups', label: 'Your active groups', labelAr: 'جروباتك النشطة', value: groupIds.length },
  ]
}
