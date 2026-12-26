/**
 * POST /api/substitute-assignments/[id]/respond
 * Body: { decision: 'ACCEPT' | 'DECLINE' } | { decision: 'WITHDRAW', reason } — said yes and cannot come any more (S2632)
 * Only the substitute themselves (or an admin acting for them) can respond.
 * Accepting is what makes the assignment show up in anyone's schedule.
 */

import { clashAccepted } from '@/lib/schedule/clash'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { notifySubstitute } from '@/lib/notifications/session-events'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { busyOnDate, busyText, sessionTime } from '@/lib/teachers/busy-on-date'
import { INSTRUCTOR_BUSY, withCover, withInstructor } from '@/lib/teachers/instructor-lock'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { canSeeGroup } from '@/lib/places/server'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { dropCover, familiesKnowOfCover, hoursToCover } from '@/lib/teachers/cover-drop'
import { getTeacherByUserId } from '@/lib/academic/teacher-scope'
import type { Role } from '@prisma/client'

const bodySchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('ACCEPT') }), z.object({ decision: z.literal('DECLINE') }),
  z.object({ decision: z.literal('WITHDRAW'), reason: z.string().trim().min(3, 'Write the reason · اكتب السبب').max(SHORT_MAX, SHORT_TOO_LONG) }),
])

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role

  const { id } = await params
  const assignment = await prisma.substituteAssignment.findUnique({
    where: { id },
    include: {
      originalTeacher: { select: { userId: true, firstName: true, lastName: true } },
      substituteTeacher: { select: { id: true, userId: true } },
      classSection: { select: { className: true, sectionName: true } },
    },
  })
  if (!assignment) return errors.notFound('Substitute assignment')
  if (role === 'TEACHER') {
    const teacher = await getTeacherByUserId(session.user.id)
    if (!teacher || teacher.id !== assignment.substituteTeacherId) return errors.forbidden()
  } else {
    const denied = requirePermission(role, 'teacher_absences', 'update')
    if (denied) return denied
    // security night 25/12: a manager answers only for a group of his own places
    if (!(await canSeeGroup(session.user, assignment.classSectionId))) return errors.forbidden()
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  // S2632: before the session begins only; after that the front desk sorts it out
  if (parsed.data.decision === 'WITHDRAW') {
    if (assignment.status !== 'CONFIRMED') return errors.conflict('Only a session you accepted · الحصة دي مش متوافق عليها')
    const hours = await hoursToCover(assignment.classSectionId, assignment.date.toISOString().slice(0, 10))
    if (hours !== null ? hours <= 0 : assignment.date.toISOString().slice(0, 10) < cairoToday()) return errorResponse('TOO_LATE', 'This session has begun · الحصة دي بدأت خلاص', 409)
    if (!(await dropCover(id, session.user.id, parsed.data.reason))) return errors.conflict('This assignment has already been responded to')
    return successResponse(await prisma.substituteAssignment.findUniqueOrThrow({ where: { id } }))
  }
  if (assignment.status !== 'PENDING_SUBSTITUTE_APPROVAL') return errors.conflict('This assignment has already been responded to')

  // S2626: he may have accepted another cover (or got a group) at that hour since he was asked; answered once only
  const day = assignment.date.toISOString().slice(0, 10), accept = parsed.data.decision === 'ACCEPT'
  const busy = () => errorResponse('BUSY', INSTRUCTOR_BUSY, 409)
  const refused = await withCover(assignment.classSectionId, day, () => withInstructor(assignment.substituteTeacherId, async () => {
    if (accept && await prisma.substituteAssignment.count({ where: { classSectionId: assignment.classSectionId, date: assignment.date, status: 'CONFIRMED', id: { not: id } } })) return errorResponse('COVERED', 'Another instructor covers this session already · فيه مدرب تاني بيغطي الحصة دي خلاص', 409)
    // S2707: the session as it is now: it may have been made longer, or moved away, since he was asked
    const at = accept ? await sessionTime(assignment.classSectionId, day) : null
    if (at?.off) return errorResponse('DAY_OFF', 'This session is not on that day any more · الحصة دي مابقتش في اليوم ده', 409)
    const clash = at && await busyOnDate(assignment.substituteTeacherId, day, { ...at, groupId: assignment.classSectionId })
    if (clash && !(await clashAccepted(id))) return errorResponse('TEACHER_PROBLEM', busyText(clash), 409)
    const done = await prisma.substituteAssignment.updateMany({ where: { id, status: 'PENDING_SUBSTITUTE_APPROVAL' }, data: { status: accept ? 'CONFIRMED' : 'DECLINED', respondedAt: new Date() } })
    return done.count ? null : errors.conflict('This assignment has already been responded to')
  }, busy), busy)
  if (refused) return refused
  const updated = await prisma.substituteAssignment.findUniqueOrThrow({ where: { id } })

  try {
    await prisma.notification.create({
      data: {
        userId: assignment.originalTeacher.userId,
        title: parsed.data.decision === 'ACCEPT' ? 'Substitute confirmed' : 'Substitute declined',
        message: parsed.data.decision === 'ACCEPT'
          ? `Your session for ${assignment.classSection.className} ${assignment.classSection.sectionName} on ${assignment.date.toISOString().slice(0, 10)} is covered.`
          : `The substitute declined your session for ${assignment.classSection.className} ${assignment.classSection.sectionName} on ${assignment.date.toISOString().slice(0, 10)} — a new substitute is needed.`,
        titleAr: parsed.data.decision === 'ACCEPT' ? 'البديل وافق' : 'البديل اعتذر',
        messageAr: parsed.data.decision === 'ACCEPT'
          ? `حصتك في ${assignment.classSection.className} ${assignment.classSection.sectionName} يوم ${assignment.date.toISOString().slice(0, 10)} اتغطت.`
          : `البديل اعتذر عن حصتك في ${assignment.classSection.className} ${assignment.classSection.sectionName} يوم ${assignment.date.toISOString().slice(0, 10)} — محتاجين بديل تاني.`,
        type: parsed.data.decision === 'ACCEPT' ? 'SUBSTITUTE_CONFIRMED' : 'SUBSTITUTE_DECLINED',
        relatedId: assignment.id,
      },
    })
  } catch (notifErr) {
    console.error('[SUBSTITUTE_RESPOND] notification failed:', notifErr)
  }

  // a02 M3: a One-to-One the family wanted a substitute for goes back to the staff to choose another
  if (parsed.data.decision !== 'ACCEPT') await (await import('@/lib/one-to-one/sessions')).substituteDeclined(updated.classSectionId, updated.date)
  if (parsed.data.decision === 'ACCEPT' && !(await familiesKnowOfCover(updated.classSectionId, updated.date))) await notifySubstitute(updated.classSectionId, updated.date.toISOString().slice(0, 10))
  // S2425: the school / nursery of that group is told too (setting «notices.substitute»)
  if (parsed.data.decision === 'ACCEPT') await (await import('@/lib/partner-portal/notices')).substituteToPartner(updated.classSectionId, updated.date.toISOString().slice(0, 10), updated.substituteTeacherId)
  return successResponse(updated)
}
