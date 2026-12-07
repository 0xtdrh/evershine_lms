/**
 * GET /api/reports/substitute-reconciliation
 * Every CONFIRMED substitute assignment — the covering teacher earned an
 * extra session, the original teacher missed one. For each side it returns
 * the bonus/deduction already recorded (with its amount, so it can be shown
 * and removed) or, if none yet, a suggested amount: the GROUP's own
 * per-session rate (falling back to the teacher's default rate).
 * Restricted to roles that can edit fees — it exposes other teachers' pay.
 */

import { groupWhere } from '@/lib/places/rules'
import { requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { resolveGroupSessionRate } from '@/lib/groups/teacher-pay'
import { getSessionNumberForDate } from '@/lib/teachers/schedule'
import type { Role } from '@prisma/client'

export async function GET(_request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'fees', 'update') ?? requirePermission(role, 'salaries', 'read')
  if (denied) return denied

  // M0: groups of the person's places
  const places = await requestPlaces(session.user)

  const rows = await prisma.substituteAssignment.findMany({
    where: {
      status: 'CONFIRMED',
      ...(!places.all && { classSection: groupWhere(places) }),
    },
    include: {
      classSection: { select: { id: true, className: true, sectionName: true, campusId: true } },
      originalTeacher: { select: { id: true, firstName: true, lastName: true } },
      substituteTeacher: { select: { id: true, firstName: true, lastName: true } },
      payAdjustments: { select: { id: true, teacherId: true, amount: true } },
      teacherAbsence: { select: { reason: true } },
    },
    orderBy: { date: 'desc' },
  })

  const result = []
  for (const r of rows) {
    const dateStr = r.date.toISOString().slice(0, 10)
    const [substituteRate, originalRate, sessionInfo, countedForAbsent] = await Promise.all([
      resolveGroupSessionRate(r.classSection.id, r.substituteTeacher.id, dateStr),
      resolveGroupSessionRate(r.classSection.id, r.originalTeacher.id, dateStr),
      getSessionNumberForDate(r.classSection.id, dateStr),
      // 2026-10-25 (live test): is the missed session still counted for the absent instructor's per-session pay?
      // When the substitute marked the attendance it is counted for the substitute only — a deduction would be a 2nd cut.
      prisma.enrollmentAttendanceRecord.findFirst({
        where: {
          attendanceDate: r.date, studentEnrollment: { classSectionId: r.classSection.id },
          OR: [{ taughtByTeacherId: r.originalTeacher.id }, { AND: [{ taughtByTeacherId: null }, { markedByTeacherId: r.originalTeacher.id }] }],
        },
        select: { id: true },
      }).then((x) => !!x),
    ])
    const marked = await prisma.enrollmentAttendanceRecord.count({ where: { attendanceDate: r.date, studentEnrollment: { classSectionId: r.classSection.id } } })
    // per-session pay already leaves the session out (attendance saved, not counted for him) → no deduction suggested
    const alreadyExcluded = marked > 0 && !countedForAbsent
    const substituteAdj = r.payAdjustments.find((a) => a.teacherId === r.substituteTeacher.id)
    const originalAdj = r.payAdjustments.find((a) => a.teacherId === r.originalTeacher.id)

    result.push({
      id: r.id,
      date: r.date,
      groupLabel: `${r.classSection.className} ${r.classSection.sectionName}`,
      classSectionId: r.classSection.id,
      reason: r.teacherAbsence.reason,
      sessionNumber: sessionInfo?.sessionNumber ?? null,
      totalSessions: sessionInfo?.totalSessions ?? null,
      substituteTeacher: { id: r.substituteTeacher.id, name: `${r.substituteTeacher.firstName} ${r.substituteTeacher.lastName}` },
      originalTeacher: { id: r.originalTeacher.id, name: `${r.originalTeacher.firstName} ${r.originalTeacher.lastName}` },
      substituteAdjustment: substituteAdj ? { id: substituteAdj.id, amount: Number(substituteAdj.amount) } : null,
      originalAdjustment: originalAdj ? { id: originalAdj.id, amount: Number(originalAdj.amount) } : null,
      suggestedBonusAmount: substituteRate,
      suggestedDeductionAmount: alreadyExcluded ? null : originalRate,
      deductionAlreadyExcluded: alreadyExcluded,
    })
  }

  return successResponse(result)
}
