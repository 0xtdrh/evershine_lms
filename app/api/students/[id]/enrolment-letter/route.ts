/**
 * GET /api/students/[id]/enrolment-letter — 950 (owner 16/12): the real facts for the enrolment letter (no template praise):
 * the active group, its course + level + place, and the day the student started (first attendance in TechNova, else the
 * day of joining). documents:read + the student in the viewer's places (or the student / family themselves).
 */

import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { canSeeStudent } from '@/lib/places/server'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'documents', 'read')
  if (denied) return denied
  const { id } = await params
  if (!(await canSeeStudent(session.user as never, id))) return errors.forbidden()
  const [active, first, joined] = await Promise.all([
    prisma.studentEnrollment.findFirst({
      where: { studentId: id, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' },
      select: { classSection: { select: { className: true, sectionName: true, campus: { select: { name: true } }, level: { select: { name: true, subject: { select: { name: true } } } } } } },
    }),
    prisma.enrollmentAttendanceRecord.findFirst({ where: { studentEnrollment: { studentId: id } }, orderBy: { attendanceDate: 'asc' }, select: { attendanceDate: true } }),
    prisma.studentEnrollment.findFirst({ where: { studentId: id }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
  ])
  const g = active?.classSection
  const since = first?.attendanceDate ?? joined?.createdAt ?? null
  return successResponse({
    group: g ? [g.className, g.sectionName].filter(Boolean).join(' - ') : null,
    course: g?.level?.subject?.name ?? null, level: g?.level?.name ?? null, place: g?.campus?.name ?? null,
    since: since ? since.toISOString().slice(0, 10) : null,
  })
}
