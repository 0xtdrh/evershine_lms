/**
 * GET /api/dashboard — aggregated stats for the dashboard.
 * Returns different data depending on the user's role.
 *
 * WHY $transaction for all counts: Ensures all stats are from the same
 * DB snapshot. Without a transaction, concurrent writes between queries
 * could produce inconsistent totals.
 *
 * TRADEOFF: This query is read-heavy. If p95 latency degrades, consider
 * caching the result in Upstash Redis with a 5-minute TTL.
 */

import { campusWhere, studentWhere, teacherWhere } from '@/lib/places/rules'
import { requestPlaces } from '@/lib/places/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { reserveBalance } from '@/lib/finance/reserve'
import { checkPermission } from '@/lib/rbac'
import type { Prisma, Role } from '@prisma/client'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  // Verify that the user account is actually still active in the database.
  // This prevents suspended users from continuing to use the dashboard via unexpired JWTs.
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isActive: true }
  })
  if (!user || !user.isActive) {
    return errors.unauthorized()
  }

  const role = session.user.role as Role
  // M0: the person's places
  const places = await requestPlaces(session.user)

  // S1327: CAIRO today (date columns hold UTC midnight of the day)
  const { cairoToday } = await import('@/lib/dates/cairo')
  const today = new Date(`${cairoToday()}T00:00:00.000Z`)

  // Scope to campus for non-super-admins.
  const campusFilter = studentWhere(places) as Prisma.StudentWhereInput
  const teacherCampusFilter = teacherWhere(places) as Prisma.TeacherWhereInput
  const invoiceCampusFilter: Prisma.FeeInvoiceWhereInput = Object.keys(campusFilter).length
    ? { student: campusFilter }
    : {}
  const paymentCampusFilter: Prisma.FeePaymentWhereInput = Object.keys(campusFilter).length
    ? { student: campusFilter }
    : {}
  const legacyAttendanceCampusFilter: Prisma.AttendanceWhereInput = Object.keys(campusFilter).length
    ? { class: campusWhere(places) }
    : {}
  const modernAttendanceCampusFilter: Prisma.EnrollmentAttendanceRecordWhereInput = Object.keys(campusFilter).length
    ? { studentEnrollment: { student: campusFilter } }
    : {}
  
  let studentClassId: string | undefined
  if (role === 'STUDENT') {
    const student = await prisma.student.findUnique({
      where: { userId: session.user.id },
      select: { classId: true }
    })
    if (student?.classId) {
      studentClassId = student.classId
    }
  }

  // SECURITY: students and parents must never receive company-wide numbers
  // (student counts, fees collected/outstanding, reserve fund, recent
  // admissions). The student home page only uses upcomingExams; parents are
  // redirected to My Children and do not use this endpoint at all.
  if (role === 'STUDENT' || role === 'PARENT' || role === 'GUARDIAN') {
    const upcomingExams = role === 'STUDENT' && studentClassId
      ? await prisma.exam.findMany({
          where: { startDate: { gte: today }, isActive: true, classId: studentClassId },
          orderBy: { startDate: 'asc' },
          take: 5,
          select: { id: true, name: true, startDate: true, endDate: true, class: { select: { name: true } } },
        })
      : []
    return successResponse({
      students: { total: 0, active: 0, feePending: 0, feeOverdue: 0 },
      teachers: { total: 0 },
      finance: { totalCollected: 0, totalPending: 0, reserveFundBalance: 0, latestReserveContribution: null, metricSource: 'hidden_for_portal_roles' },
      attendance: { todayPresent: 0, todayTotal: 0, attendanceRate: 0, metricSource: 'hidden_for_portal_roles' },
      upcomingExams,
      recentAdmissions: [],
    })
  }

  const [
    totalStudents,
    activeStudents,
    totalTeachers,
    totalFeeCollected,
    outstandingInvoices,
    legacyPresentRows,
    modernPresentRows,
    upcomingExams,
    recentAdmissions,
  ] = await prisma.$transaction([
    prisma.student.count({ where: { ...campusFilter, isActive: true } }),
    prisma.student.count({ where: { ...campusFilter, isActive: true, enrollmentStatus: 'ACTIVE' } }),
    prisma.teacher.count({ where: { ...teacherCampusFilter, isActive: true } }),
    prisma.feePayment.aggregate({
      where: {
        status: 'COMPLETED',
        ...paymentCampusFilter,
      },
      _sum: { amount: true },
    }),
    prisma.feeInvoice.findMany({
      where: {
        ...invoiceCampusFilter,
        status: { notIn: ['PAID', 'CANCELLED'] },
      },
      select: {
        studentId: true,
        status: true,
        dueDate: true,
        totalAmount: true,
        paidAmount: true,
      },
    }),
    prisma.attendance.findMany({
      where: {
        date: today,
        status: { in: ['PRESENT', 'LATE'] },
        ...legacyAttendanceCampusFilter,
      },
      select: { studentId: true },
    }),
    prisma.enrollmentAttendanceRecord.findMany({
      where: {
        attendanceDate: today,
        status: { in: ['PRESENT', 'LATE'] },
        ...modernAttendanceCampusFilter,
      },
      select: { studentEnrollment: { select: { studentId: true } } },
    }),
    prisma.exam.findMany({
      where: {
        startDate: { gte: today },
        isActive: true,
        ...(!places.all ? { class: campusWhere(places) } : {}),
      },
      orderBy: { startDate: 'asc' },
      take: 5,
      select: { id: true, name: true, startDate: true, endDate: true, class: { select: { name: true } } },
    }),
    prisma.student.findMany({
      where: { ...campusFilter, isActive: true },
      // training note 16 (16/12): the newest children added (desk / bookings), not the admission date typed on the form
      orderBy: [{ createdAt: 'desc' }, { admissionDate: 'desc' }],
      take: 5,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        registrationNumber: true,
        admissionDate: true,
        campus: { select: { name: true } },
        batch: { select: { name: true } },
      },
    }),
  ])

  const invoiceBalances = outstandingInvoices.map((invoice) => ({
    studentId: invoice.studentId,
    status: invoice.status,
    dueDate: invoice.dueDate,
    balance: Math.max(0, Number(invoice.totalAmount) - Number(invoice.paidAmount)),
  }))
  const pendingInvoiceBalances = invoiceBalances.filter((invoice) => invoice.balance > 0)
  const totalFeePending = pendingInvoiceBalances.reduce((sum, invoice) => sum + invoice.balance, 0)
  const feePendingCount = new Set(pendingInvoiceBalances.map((invoice) => invoice.studentId)).size
  const feeOverdueCount = new Set(
    pendingInvoiceBalances
      .filter((invoice) => invoice.status === 'OVERDUE' || invoice.dueDate < today)
      .map((invoice) => invoice.studentId)
  ).size

  const presentStudentIds = new Set<string>()
  for (const row of legacyPresentRows) presentStudentIds.add(row.studentId)
  for (const row of modernPresentRows) presentStudentIds.add(row.studentEnrollment.studentId)
  const todayAttendanceCount = presentStudentIds.size
  const totalStudentsForRate = activeStudents
  const attendanceRate =
    totalStudentsForRate > 0
      ? Math.round((todayAttendanceCount / totalStudentsForRate) * 100)
      : 0

  const latestReserveFund = role === 'SUPER_ADMIN'
    ? await prisma.reserveFundLedger.findFirst({
        orderBy: { transactionDate: 'desc' },
        select: {
          cumulativeTotal: true,
          contributionAmount: true,
          periodLabel: true,
          transactionDate: true,
        },
      })
    : null

  // training note 15 (16/12): say which places the numbers are for when the person does not see them all
  const placeIds = places.all ? [] : [...new Set([...(places.campusIds ?? []), ...(places.primary ? [places.primary] : [])])]
  const scopeNames = placeIds.length ? (await prisma.campus.findMany({ where: { id: { in: placeIds } }, select: { name: true }, orderBy: { name: 'asc' } })).map((c) => c.name) : []
  // hunt 18/12: money numbers only for who may see invoices (instructors had their students' paid / owed totals here)
  const seesMoney = checkPermission(role, 'fees', 'read')
  return successResponse({
    scope: places.all ? null : scopeNames,
    students: {
      total: totalStudents,
      active: activeStudents,
      feePending: seesMoney ? feePendingCount : 0,
      feeOverdue: seesMoney ? feeOverdueCount : 0,
    },
    teachers: { total: totalTeachers },
    finance: {
      totalCollected: seesMoney ? Number(totalFeeCollected._sum.amount ?? 0) : 0,
      totalPending: seesMoney ? totalFeePending : 0,
      reserveFundBalance: role === 'SUPER_ADMIN' ? await reserveBalance() : 0,
      latestReserveContribution: latestReserveFund
        ? {
            amount: Number(latestReserveFund.contributionAmount ?? 0),
            periodLabel: latestReserveFund.periodLabel,
            transactionDate: latestReserveFund.transactionDate,
          }
        : null,
      metricSource: 'fee_invoices_and_payments',
    },
    attendance: {
      todayPresent: todayAttendanceCount,
      todayTotal: totalStudentsForRate,
      attendanceRate,
      metricSource: 'student_attendance_records',
    },
    upcomingExams,
    recentAdmissions,
  })
}
