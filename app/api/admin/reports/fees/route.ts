/**
 * GET /api/admin/reports/fees — outstanding ledger, total collected fee amounts, and overdue accounts.
 */

import { withStudentMoney } from '@/lib/students/money-summary'
import { invoiceWhere, studentWhere } from '@/lib/places/rules'
import { requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import type { Role } from '@prisma/client'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const role = session.user.role as Role
  // hunt 18/12: a money report needs the money permission (documents:read let instructors read their students' fees)
  if (!checkPermission(role, 'documents', 'read') || !checkPermission(role, 'fees', 'read')) return errors.forbidden()

  // M0: the person's places
  const places = await requestPlaces(session.user)
  const campusFilter = studentWhere(places)

  const [totalCollected, rows] = await Promise.all([
    // Total collected sum (payments completed)
    prisma.feePayment.aggregate({
      where: {
        status: 'COMPLETED',
        ...(places.all ? {} : { invoice: invoiceWhere(places) }),
      },
      _sum: {
        amount: true,
      },
    }),
    // Fetch all active students with their current fee profiles
    prisma.student.findMany({
      where: {
        isActive: true,
        ...campusFilter,
      },
      orderBy: {
        dueAmount: 'desc',
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        rollNumber: true,
        registrationNumber: true,
        totalFeeAmount: true,
        paidAmount: true,
        dueAmount: true,
        feeStatus: true,
        class: { select: { name: true } },
        section: true,
        campus: { select: { name: true } },
      },
    }),
  ])

  const students = (await withStudentMoney(rows)).sort((a, b) => b.dueAmount - a.dueAmount) // S2544
  const totalOutstanding = students.reduce((sum, s) => sum + Number(s.dueAmount), 0)
  const overdueCount = students.filter(s => Number(s.dueAmount) > 0).length

  const studentsList = students.map(student => ({
    name: `${student.firstName} ${student.lastName}`,
    classSection: `${student.class?.name || 'Scholar'} - ${student.section || 'General'}`,
    registrationNumber: student.registrationNumber,
    rollNumber: student.rollNumber || 'N/A',
    totalFee: Number(student.totalFeeAmount),
    paidFee: Number(student.paidAmount),
    dueFee: Number(student.dueAmount),
    status: student.feeStatus,
    campus: student.campus?.name || 'N/A',
  }))

  const overdueStudentsList = studentsList.filter(s => s.dueFee > 0)

  return successResponse({
    totalOutstanding,
    totalCollected: Number(totalCollected._sum.amount ?? 0),
    overdueStudentsCount: overdueCount,
    overdueStudentsList,
    studentsList,
  })
}
