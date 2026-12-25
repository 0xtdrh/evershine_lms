/**
 * POST /api/teacher-absences/[id]/assign-substitute
 * Body: { classSectionId, substituteTeacherId }
 * Creates the assignment as PENDING_SUBSTITUTE_APPROVAL — it isn't
 * confirmed (and doesn't show up in anyone's schedule) until the
 * substitute accepts via /api/substitute-assignments/[id]/respond.
 */

import { clashAnswer } from '@/lib/schedule/clash'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, createdResponse } from '@/lib/api-response'
import { AWAY, busyOnDate, busyText, sessionTime } from '@/lib/teachers/busy-on-date'
import { INSTRUCTOR_BUSY, withCover, withInstructor } from '@/lib/teachers/instructor-lock'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { canSeeTeacher } from '@/lib/places/server'
import { getSessionNumberForDate } from '@/lib/teachers/schedule'
import type { Role } from '@prisma/client'

const bodySchema = z.object({
  classSectionId: z.string().min(1),
  substituteTeacherId: z.string().min(1),
  goAhead: z.boolean().optional(),
})

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'teacher_absences', 'approve')
  if (denied) return denied

  const { id } = await params
  const absence = await prisma.teacherAbsence.findUnique({
    where: { id },
    include: { teacher: { select: { firstName: true, lastName: true } } },
  })
  if (!absence) return errors.notFound('Absence request')
  if (!(await canSeeTeacher(session.user, absence.teacherId))) return errors.forbidden()
  if (absence.status !== 'APPROVED') return errors.conflict('The absence must be approved before assigning a substitute')

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  if (parsed.data.substituteTeacherId === absence.teacherId) {
    return errors.conflict('The substitute cannot be the same teacher who is absent')
  }

  const existing = await prisma.substituteAssignment.findFirst({
    where: { teacherAbsenceId: id, classSectionId: parsed.data.classSectionId, status: { not: 'DECLINED' } },
  })
  if (existing) return errors.conflict('This session already has a substitute assigned or pending')

  const substitute = await prisma.teacher.findUnique({ where: { id: parsed.data.substituteTeacherId }, select: { id: true, userId: true, isActive: true } })
  if (!substitute) return errors.notFound('Substitute teacher')
  // hunt 18/12: an accepted substitute opens the group's roster for the day, so the group must really be one of the absent
  // instructor's sessions that day, and the substitute an active instructor this person may manage, allowed in that place
  if (!substitute.isActive || !(await canSeeTeacher(session.user, substitute.id))) return errors.notFound('Substitute teacher')
  if (absence.classSectionId && absence.classSectionId !== parsed.data.classSectionId) return errors.conflict('This absence is for another group · الغياب ده لجروب تاني')
  const { getTeacherSessionsOnDate } = await import('@/lib/teachers/schedule')
  const theirs = await getTeacherSessionsOnDate(absence.teacherId, absence.date)
  if (!theirs.some((x) => x.classSectionId === parsed.data.classSectionId)) return errors.conflict('The absent instructor has no session of this group that day · المدرب الغايب معندوش حصة للجروب ده اليوم ده')
  const grp = await prisma.classSection.findUnique({ where: { id: parsed.data.classSectionId }, select: { campusId: true, levelId: true } })
  if (grp) {
    const { bodyTeacherRefusal } = await import('@/lib/partners/body-teacher-engine')
    const refusal = await bodyTeacherRefusal(substitute.id, grp.campusId, grp.levelId)
    if (refusal) return errors.conflict(refusal)
  }

  // S2626: not somebody who teaches (or covers) at that hour that day; one request at a time for a session
  const day = absence.date.toISOString().slice(0, 10)
  const busy = () => errorResponse('BUSY', INSTRUCTOR_BUSY, 409)
  const made = await withCover(parsed.data.classSectionId, day, () => withInstructor(substitute.id, async () => {
    if (await prisma.substituteAssignment.count({ where: { classSectionId: parsed.data.classSectionId, date: absence.date, status: { not: 'DECLINED' } } })) return errors.conflict('This session already has a substitute assigned or pending')
    const at = await sessionTime(parsed.data.classSectionId, day)
    const clash = at && await busyOnDate(substitute.id, day, { ...at, groupId: parsed.data.classSectionId })
    // S2671: a manager may go on (never with somebody who is off that day)
    if (clash === AWAY) return errorResponse('TEACHER_PROBLEM', busyText(clash), 409)
    const id2 = crypto.randomUUID()
    const stop = clash ? await clashAnswer({ id: session.user.id, role: session.user.role }, [{ hard: true, text: busyText(clash) }], parsed.data.goAhead, { entityType: 'SubstituteAssignment', entityId: id2, more: { groupId: parsed.data.classSectionId, day } }) : null
    if (stop) return stop
    return prisma.substituteAssignment.create({
      data: {
        id: id2,
        teacherAbsenceId: id,
        classSectionId: parsed.data.classSectionId,
        date: absence.date,
        originalTeacherId: absence.teacherId,
        substituteTeacherId: parsed.data.substituteTeacherId,
        assignedBy: session.user.id,
      },
    })
  }, busy), busy)
  if (made instanceof Response) return made
  const assignment = made

  try {
    const dateStr = absence.date.toISOString().slice(0, 10)
    const [sessionInfo, group] = await Promise.all([
      getSessionNumberForDate(parsed.data.classSectionId, dateStr),
      prisma.classSection.findUnique({
        where: { id: parsed.data.classSectionId },
        select: { className: true, sectionName: true },
      }),
    ])
    const sessionText = sessionInfo ? `session ${sessionInfo.sessionNumber} of ${sessionInfo.totalSessions}` : 'a session'
    const groupText = group ? ` (${group.className} ${group.sectionName})` : ''
    await prisma.notification.create({
      data: {
        userId: substitute.userId,
        title: 'Substitute session request',
        message: `You're requested to cover ${sessionText}${groupText} for ${absence.teacher.firstName} ${absence.teacher.lastName} on ${dateStr}. Please accept or decline in My Substitutions.`,
        titleAr: 'طلب حصة بديلة',
        messageAr: `مطلوب منك تغطي ${sessionInfo ? `حصة ${sessionInfo.sessionNumber} من ${sessionInfo.totalSessions}` : 'حصة'}${groupText} مكان ${absence.teacher.firstName} ${absence.teacher.lastName} يوم ${dateStr}. وافق أو ارفض من «حصصي البديلة».`,
        type: 'SUBSTITUTE_REQUESTED',
        relatedId: assignment.id,
      },
    })
  } catch (notifErr) {
    console.error('[ASSIGN_SUBSTITUTE] notification failed:', notifErr)
  }

  return createdResponse(assignment, 'Substitute requested — awaiting their acceptance')
}
