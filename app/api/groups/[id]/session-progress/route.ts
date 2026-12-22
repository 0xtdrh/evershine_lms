/**
 * GET /api/groups/[id]/session-progress
 * Read-only. Tells the attendance-marking screen where this group is in its
 * current cycle: "Session X of N", and whether this would be the last
 * session (so the teacher knows the level is about to close). Never writes
 * anything — purely informational, computed the same way the automatic
 * cycle-closing logic (lib/groups/sync-progress.ts) counts sessions.
 */

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sessionsPerCycle as cycleSessionCount } from '@/lib/groups/cycle-rules'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { resolveCycleStart } from '@/lib/groups/cycle-start'
import type { Role } from '@prisma/client'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'attendance', 'read')
  if (denied) return denied

  const { id } = await params
  // security probe 4/12: only a group of the person's places (instructors: their groups and the ones they cover)
  const user = { id: session.user.id, role: String(role), campusId: (session.user as { campusId?: string | null }).campusId ?? null }
  const allowed = role === 'TEACHER'
    ? await (await import('@/lib/lms/engine')).canManageGroupLessons(user, id)
    : await (await import('@/lib/places/server')).canSeeGroup(user, id)
  if (!allowed) return errors.forbidden()
  const group = await prisma.classSection.findUnique({
    where: { id },
    select: {
      currentCycleNumber: true,
      currentCycleStartDate: true,
      startDate: true,
      cycleSessions: true,
      level: {
        select: {
          name: true,
          numberOfMonths: true,
          numberOfSessions: true,
          pricingType: true,
          subject: { select: { name: true } },
        },
      },
    },
  })
  if (!group) return errors.notFound('Group')

  if (!group.level) {
    return successResponse({ hasLevel: false })
  }

  const cycleStart = await resolveCycleStart(id, group.currentCycleStartDate, group.startDate)
  const sessionsPerCycle = cycleSessionCount(group.level, group.cycleSessions)

  let sessionsSoFar = 0
  if (cycleStart) {
    const records = await prisma.enrollmentAttendanceRecord.findMany({
      where: { studentEnrollment: { classSectionId: id }, attendanceDate: { gte: cycleStart } },
      select: { attendanceDate: true },
      distinct: ['attendanceDate'],
    })
    sessionsSoFar = records.length
  }

  return successResponse({
    hasLevel: true,
    courseName: group.level.subject.name,
    levelName: group.level.name,
    cycleNumber: group.currentCycleNumber,
    sessionsSoFar,
    sessionsPerCycle,
    // The NEXT session marked would be number (sessionsSoFar + 1); this is
    // the last one for the cycle if that equals the total. FB04 (22/12): never capped — past the month
    // it reads «extra session (5 — the month had 4)» like every other screen (lib/groups/session-label.ts).
    nextSessionNumber: sessionsSoFar + 1,
    // exactly the last one — once the month is past its sessions this is false (the page shows «extra session»)
    isLastSessionOfCycle: sessionsSoFar + 1 === sessionsPerCycle,
  })
}
