/**
 * GET /api/groups/[id]/financials
 * Per-student payment ledger for this group (every invoice generated for
 * it, with its payments), plus group-level totals: expected, collected,
 * outstanding. Read-only — actual payment recording stays in the existing
 * accountant/fees flow, not duplicated here.
 */

import { canSeeGroup } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { findGroupInstructorOffering } from '@/lib/groups/instructor'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { computeTeacherGroupPay, formerTeachersPay } from '@/lib/groups/teacher-pay'
import type { Role } from '@prisma/client'
import { checkPermission } from '@/lib/rbac'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'fees', 'read')
  if (denied) return denied

  const { id } = await params
  const group = await prisma.classSection.findUnique({ where: { id }, select: { campusId: true, currentCycleNumber: true } })
  if (!group) return errors.notFound('Group')

  // M0: the group's place (or a single group given to this person)
  if (!(await canSeeGroup(session.user, id))) return errors.forbidden()

  const invoices = await prisma.feeInvoice.findMany({
    where: { classSectionId: id },
    orderBy: [{ studentId: 'asc' }, { cycleNumber: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      challanNumber: true,
      month: true,
      cycleNumber: true,
      totalAmount: true,
      paidAmount: true,
      refundedAmount: true,
      status: true,
      dueDate: true,
      student: { select: { id: true, firstName: true, lastName: true, fullNameEn: true, registrationNumber: true } },
      payments: {
        where: { status: 'COMPLETED' },
        select: { id: true, amount: true, paymentDate: true, paymentMethod: true, status: true },
        orderBy: { paymentDate: 'asc' },
      },
    },
  })

  const byStudent = new Map<
    string,
    { studentId: string; name: string; registrationNumber: string; invoices: typeof invoices }
  >()
  for (const inv of invoices) {
    const key = inv.student.id
    if (!byStudent.has(key)) {
      byStudent.set(key, {
        studentId: inv.student.id,
        name: inv.student.fullNameEn || `${inv.student.firstName} ${inv.student.lastName}`,
        registrationNumber: inv.student.registrationNumber,
        invoices: [],
      })
    }
    byStudent.get(key)!.invoices.push(inv)
  }

  let totalExpected = 0
  let totalCollected = 0
  for (const inv of invoices) {
    if (inv.status === 'CANCELLED') continue // phase 3 (4/12): a cancelled invoice is not money expected
    totalExpected += Number(inv.totalAmount)
    totalCollected += Number(inv.paidAmount) - Number(inv.refundedAmount) // net of refunds
  }

  // Teacher pay + profit — only computed when a teacher is actually
  // assigned; otherwise the group has no compensation to net against.
  let teacherPay = null
  const activeYear = await getActiveAcademicYear()
  const offering = activeYear ? await findGroupInstructorOffering(id, activeYear.id) : null
  if (offering?.teacherId) {
    const breakdown = await computeTeacherGroupPay(id, offering.teacherId, group.currentCycleNumber)
    teacherPay = {
      teacherId: offering.teacherId,
      teacherName: `${offering.teacher!.firstName} ${offering.teacher!.lastName}`,
      ...breakdown,
    }
  }

  const formerPay = await formerTeachersPay(id, group.currentCycleNumber) // S2668

  // Bonuses/deductions that came from substitute coverage (a covering
  // teacher's extra session, an absent teacher's missed one). Listed for
  // EVERY teacher involved — not just the current instructor — with the
  // reason, so they're visible in one place.
  const substituteRows = await prisma.teacherPayAdjustment.findMany({
    where: { classSectionId: id, substituteAssignmentId: { not: null } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, teacherId: true, amount: true, reason: true, createdAt: true,
      teacher: { select: { firstName: true, lastName: true } },
      substituteAssignment: { select: { date: true } },
    },
  })
  const substituteAdjustments = substituteRows.map((a) => ({
    id: a.id,
    teacherId: a.teacherId,
    teacherName: `${a.teacher.firstName} ${a.teacher.lastName}`,
    amount: Number(a.amount),
    reason: a.reason,
    sessionDate: a.substituteAssignment?.date ?? null,
    createdAt: a.createdAt.toISOString(),
  }))

  // The instructor's own adjustments are already inside teacherPay.total —
  // only add the ones that aren't, so nothing is counted twice.
  const alreadyCounted = new Set([...(teacherPay ? [teacherPay] : []), ...formerPay].flatMap((p) => p.adjustments.map((a) => a.id)))
  const extraTeacherCost = substituteAdjustments
    .filter((a) => !alreadyCounted.has(a.id))
    .reduce((sum, a) => sum + a.amount, 0)

  const teacherCost = (teacherPay?.total ?? 0) + formerPay.reduce((n, p) => n + p.total, 0) + extraTeacherCost
  const profit = totalCollected - teacherCost

  // instructor pay + group profit only for people who may see salaries (owner: the front desk / branch manager never see pay or profit)
  const seesPay = checkPermission(role, 'salaries', 'read')
  return successResponse({
    students: Array.from(byStudent.values()),
    totals: {
      expected: totalExpected,
      collected: totalCollected,
      outstanding: totalExpected - totalCollected,
      teacherPay: seesPay ? teacherCost : null,
      profit: seesPay ? profit : null,
    },
    teacherPay: seesPay ? teacherPay : null,
    formerTeachersPay: seesPay ? formerPay : [],
    substituteAdjustments: seesPay ? substituteAdjustments : [],
  })
}
