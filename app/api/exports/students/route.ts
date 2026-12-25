/**
 * GET /api/exports/students
 * Returns ALL active students (no pagination) for Excel export.
 * Includes full profile, placement, fee summary, and contact data.
 *
 * RBAC: SUPER_ADMIN, ADMIN only.
 * WHY unbounded: Export routes intentionally bypass pagination.
 *   They are admin-only, called synchronously, and results are
 *   streamed to the client as a file — not rendered in the UI.
 *   Max expected rows: ~2000 students per campus, well within
 *   Neon's response window with a single optimized query.
 */

import { studentMoney } from '@/lib/students/money-summary'
import { narrow, studentWhere } from '@/lib/places/rules'
import { requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import type { Role } from '@prisma/client'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { logSensitive } from '@/lib/sensitive/engine'
import { accountOnly, childListExport } from '@/lib/sensitive/rules'
import { seesFees, withoutFeeFields } from '@/lib/fees/hide-money'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const role = session.user.role as Role
  if (!checkPermission(role, 'students', 'read')) return errors.forbidden()
  // S2667 (owner 25/12): an instructor takes no list of children out; others than the management / the desk get name, group and account
  const scope = childListExport(role)
  if (scope === 'NONE') return errors.forbidden()

  // M0: students of the person's places (the place filter can only narrow)
  const places = narrow(await requestPlaces(session.user), new URL(request.url).searchParams.get('campusId'))

  const activeYear = await getActiveAcademicYear()
  const students = await prisma.student.findMany({
    where: {
      ...studentWhere(places),
    },
    orderBy: [
      { campus: { name: 'asc' } },
      { batch: { name: 'asc' } },
      { class: { grade: 'asc' } },
      { section: 'asc' },
      { rollNumber: 'asc' },
    ],
    select: {
      id: true,
      registrationNumber: true,
      rollNumber: true,
      firstName: true,
      lastName: true,
      fatherName: true,
      gender: true,
      dateOfBirth: true,
      bloodGroup: true,
      nationality: true,
      address: true,
      city: true,
      phoneNumber: true,
      emergencyContact: true,
      email: true,
      section: true,
      academicYear: true,
      admissionDate: true,
      enrollmentStatus: true,
      feeStatus: true,
      totalFeeAmount: true,
      paidAmount: true,
      dueAmount: true,
      isActive: true,
      campus: { select: { name: true, code: true } },
      batch: { select: { name: true, code: true } },
      class: { select: { name: true, grade: true } },
      house: { select: { name: true } },
      enrollments: {
        where: {
          status: 'ACTIVE',
          ...(activeYear ? { academicYearId: activeYear.id } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          rollNumber: true,
          classSection: {
            select: {
              className: true,
              sectionName: true,
              shift: { select: { name: true, code: true } },
            },
          },
        },
      },
    },
  })

  await logSensitive(session.user.id, 'EXPORT', null, 'students list · ' + students.length + ' rows') // step 8: every export is recorded
  const owed = await studentMoney(students.map((s) => s.id)) // S2544
  // security night 25/12: no money for who may not see it (owner rules 24/10 and 8/12)
  const shape = <T extends Record<string, unknown>>(s: T) => {
    const noMoney = seesFees(role) ? s : withoutFeeFields(s)
    return scope === 'FULL' ? noMoney : accountOnly(noMoney)
  }
  // the money is added BEFORE shape(), so it can never come back for somebody who may not see it
  return successResponse(students.map(({ enrollments, id, ...student }) => ({
    ...shape({ ...student, ...owed.get(id) }),
    activeEnrollments: enrollments,
  })))
}
