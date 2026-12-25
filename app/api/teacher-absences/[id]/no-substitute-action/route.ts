/**
 * POST /api/teacher-absences/[id]/no-substitute-action
 * Body: { classSectionId, action: 'CONTINUE' | 'CANCEL_SESSION', reason? }
 * Used when no qualified & available substitute was found for one of an
 * absence's affected sessions. CONTINUE just closes the "needs substitute"
 * state without assigning anyone. CANCEL_SESSION records that this specific
 * session isn't happening, visible wherever the group's schedule is shown.
 */

import { NextRequest } from 'next/server'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { z } from 'zod'
import { cutText } from '@/lib/db/note'
import { prisma } from '@/lib/prisma'
import { notifySessionCancelled } from '@/lib/notifications/session-events'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { canSeeTeacher } from '@/lib/places/server'
import { getTeacherSessionsOnDate } from '@/lib/teachers/schedule'
import type { Role } from '@prisma/client'

const bodySchema = z.object({
  classSectionId: z.string().min(1),
  action: z.enum(['CONTINUE', 'CANCEL_SESSION']),
  reason: z.string().max(SHORT_MAX, SHORT_TOO_LONG).optional(),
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
  const absence = await prisma.teacherAbsence.findUnique({ where: { id } })
  if (!absence) return errors.notFound('Absence request')
  if (!(await canSeeTeacher(session.user, absence.teacherId))) return errors.forbidden()
  if (absence.status !== 'APPROVED') return errors.conflict('The absence must be approved first')

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  // S2691: only a session of THIS absence — any group's id was taken, so any session of the company could be cancelled from here
  const theirs = await getTeacherSessionsOnDate(absence.teacherId, absence.date)
  if ((absence.classSectionId && absence.classSectionId !== parsed.data.classSectionId) || !theirs.some((s) => s.classSectionId === parsed.data.classSectionId)) {
    return errors.conflict('The absent instructor has no session of this group that day · المدرب الغايب معندوش حصة للجروب ده اليوم ده')
  }

  if (parsed.data.action === 'CANCEL_SESSION') {
    const cancelled = await prisma.cancelledSession.upsert({
      where: { classSectionId_date: { classSectionId: parsed.data.classSectionId, date: absence.date } },
      create: {
        classSectionId: parsed.data.classSectionId,
        date: absence.date,
        reason: parsed.data.reason ?? cutText(`No substitute available — ${absence.reason}`, 190),
        cancelledBy: session.user.id,
      },
      update: {},
    })
    await notifySessionCancelled(parsed.data.classSectionId, absence.date.toISOString().slice(0, 10))
    return successResponse({ action: 'CANCEL_SESSION', cancelledSession: cancelled })
  }

  return successResponse({ action: 'CONTINUE' })
}
