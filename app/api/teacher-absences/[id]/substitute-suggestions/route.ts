/**
 * GET /api/teacher-absences/[id]/substitute-suggestions
 * For an APPROVED absence, returns each affected session with a list of
 * candidate substitutes — teachers qualified for that level/course/track
 * AND free at that time on that very day (S2633: their working hours and what
 * is really on that day, not their usual week). Read-only; assigning happens via /assign-substitute.
 */

import { canSeeTeacher, teachersOfPlaceWhere } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { getTeacherSessionsOnDate } from '@/lib/teachers/schedule'
import { busyOnDate, sessionTime } from '@/lib/teachers/busy-on-date'
import { worksAt } from '@/lib/teachers/availability'
import type { Role } from '@prisma/client'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'teacher_absences', 'approve')
  if (denied) return denied

  const { id } = await params
  const absence = await prisma.teacherAbsence.findUnique({ where: { id } })
  if (!absence) return errors.notFound('Absence request')
  if (!(await canSeeTeacher(session.user, absence.teacherId))) return errors.forbidden() // S2690
  if (absence.status !== 'APPROVED') return errors.conflict('Substitutes can only be suggested for an approved absence')

  const sessionsThatDay = await getTeacherSessionsOnDate(absence.teacherId, absence.date)
  const affectedSessions = absence.scope === 'SINGLE_SESSION'
    ? sessionsThatDay.filter((s) => s.classSectionId === absence.classSectionId)
    : sessionsThatDay

  const alreadyAssigned = await prisma.substituteAssignment.findMany({
    where: { teacherAbsenceId: id },
    select: { classSectionId: true, substituteTeacherId: true, status: true },
  })

  const results = []
  for (const affected of affectedSessions) {
    const group = await prisma.classSection.findUnique({
      where: { id: affected.classSectionId },
      select: { campusId: true, levelId: true, campus: { select: { partnerId: true } }, level: { select: { subjectId: true, subject: { select: { trackId: true } } } } },
    })
    // M0: only instructors who serve the group's place
    const servesPlace = group ? new Set((await prisma.teacher.findMany({ where: teachersOfPlaceWhere(group.campusId), select: { id: true } })).map((t) => t.id)) : new Set<string>()
    const levelId = group?.levelId ?? null
    const subjectId = group?.level?.subjectId ?? null
    const trackId = group?.level?.subject.trackId ?? null

    const qualified = await prisma.teacherQualifiedSubject.findMany({
      where: {
        OR: [
          ...(levelId ? [{ levelId }] : []),
          ...(subjectId ? [{ subjectId }] : []),
          ...(trackId ? [{ trackId }] : []),
        ],
      },
      select: { teacherId: true },
    })
    const qualifiedTeacherIds = [...new Set(qualified.map((q) => q.teacherId))].filter((tid) => tid !== absence.teacherId && servesPlace.has(tid))

    const candidates = []
    const day = absence.date.toISOString().slice(0, 10), at = (await sessionTime(affected.classSectionId, day)) ?? { time: affected.time, minutes: null, mode: undefined }
    for (const tid of qualifiedTeacherIds) {
      // a02 batch 4: only instructors whose working hours cover it
      if (group && !(await worksAt(tid, { day, ...at, campusId: group.campusId }))) continue
      // S2626: and nothing of theirs on that day overlaps it (own sessions, covers, moved sessions)
      if (await busyOnDate(tid, day, { ...at, groupId: affected.classSectionId })) continue
      const teacher = await prisma.teacher.findUnique({ where: { id: tid }, select: { id: true, firstName: true, lastName: true, isActive: true, partnerId: true } })
      if (!teacher?.isActive) continue
      // schools part و: a body's own instructor covers only her body's groups
      if (teacher.partnerId && teacher.partnerId !== (group?.campus?.partnerId ?? null)) continue
      candidates.push({ id: teacher.id, name: `${teacher.firstName} ${teacher.lastName}` })
    }

    // S2632: one who said no (or said he cannot any more) leaves the session open for another
    const existing = alreadyAssigned.find((a) => a.classSectionId === affected.classSectionId && a.status !== 'DECLINED')

    results.push({
      classSectionId: affected.classSectionId,
      groupLabel: `${affected.className} ${affected.sectionName}`,
      time: affected.time,
      courseName: affected.courseName,
      levelName: affected.levelName,
      candidates,
      existingAssignment: existing ?? null,
    })
  }

  return successResponse(results)
}
