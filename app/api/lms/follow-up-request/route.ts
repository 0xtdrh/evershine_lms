/**
 * S495 (owner 8/12): POST { studentId, note?, reasons? } — an instructor (or anyone on the LMS analytics) asks the office to
 * follow a student up. The office calls the family; the instructor never gets the family's number. The task goes to whoever
 * Tasks → automatic tasks says for «TEACHER_FOLLOWUP» (the front desk today, the student follow-up team later). One a student a day.
 * owner 8/12: the front desk of the group's place — a branch, or the online place for online / recorded groups.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { canSeeGroup, canSeeStudent } from '@/lib/places/server'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { requestFollowUp } from '@/lib/work/auto-engine'

export async function POST(req: NextRequest) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'students', 'read')) return errors.forbidden() // staff only (families have no students:read)
  const parsed = z.object({
    studentId: z.string().min(1).max(40),
    note: z.string().trim().max(300).default(''),
    reasons: z.array(z.string().max(40)).max(8).default([]),
    groupId: z.string().max(40).optional(),
  }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const { studentId, note, reasons, groupId } = parsed.data
  if (!(await canSeeStudent(s.user as never, studentId))) return errors.forbidden()
  const limited = await rateLimit(`followup-request:${s.user.id}`, 60, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const st = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, firstName: true, lastName: true, campusId: true } })
  if (!st) return errors.notFound('Student')
  // the group the instructor asked from (only when the child is really in it and the person sees it)
  const g = groupId && (await canSeeGroup(s.user as never, groupId)) && (await prisma.studentEnrollment.count({ where: { studentId, classSectionId: groupId } }))
    ? await prisma.classSection.findUnique({ where: { id: groupId }, select: { campusId: true } }) : null
  const r = await requestFollowUp(s.user.id, { id: st.id, name: `${st.firstName} ${st.lastName}`.trim(), campusId: st.campusId }, note, reasons, g?.campusId ?? null)
  return successResponse(r)
}
