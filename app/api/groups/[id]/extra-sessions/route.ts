/**
 * Extra one-off sessions for a group (phase A), e.g. to make up a holiday so
 * the month does not run late. They count like normal sessions.
 *
 * GET  /api/groups/[id]/extra-sessions
 * POST /api/groups/[id]/extra-sessions { date: YYYY-MM-DD, time: HH:MM, reason? }
 */

import { INSTRUCTOR_BUSY, withInstructor } from '@/lib/teachers/instructor-lock'
import { clashAnswer, sessionClashes } from '@/lib/schedule/clash'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { findGroupInstructorOffering } from '@/lib/groups/instructor'
import { canSeeGroup } from '@/lib/places/server'
import { SHORT_MAX, SHORT_TOO_LONG } from '@/lib/validation/note'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, successResponse, createdResponse } from '@/lib/api-response'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { notifyMakeupSession } from '@/lib/notifications/session-events'
import { realDay } from '@/lib/validation/day'

async function loadGroup(id: string, user: { id: string; role: string }) {
  const g = await prisma.classSection.findUnique({ where: { id }, select: { id: true, campusId: true } })
  if (!g) return { error: errors.notFound('Group') }
  if (!(await canSeeGroup(user, id))) return { error: errors.forbidden() }
  return { group: g }
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'class_sections', 'read')
  if (denied) return denied
  const { id } = await params
  const r = await loadGroup(id, session.user)
  if (r.error) return r.error
  const rows = await prisma.extraSession.findMany({ where: { classSectionId: id }, orderBy: { date: 'asc' } })
  return successResponse(rows.map((x) => ({ id: x.id, date: x.date.toISOString().slice(0, 10), time: x.time, reason: x.reason })))
}

const bodySchema = z.object({
  date: realDay(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reason: z.string().trim().max(SHORT_MAX, SHORT_TOO_LONG).optional().nullable(),
  goAhead: z.boolean().optional(),
})

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'class_sections', 'update')
  if (denied) return denied
  const { id } = await params
  const r = await loadGroup(id, session.user)
  if (r.error) return r.error
  let body: unknown
  try { body = await request.json() } catch { return errors.badRequest('Invalid JSON') }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const date = new Date(`${parsed.data.date}T00:00:00.000Z`)
  const clash = await prisma.extraSession.findUnique({ where: { classSectionId_date: { classSectionId: id, date } } })
  if (clash) return errors.conflict('This group already has an extra session on that day')
  // S2671: the instructor, the room and the children must be free then; checked and saved as one step
  const teacherId = (await findGroupInstructorOffering(id, (await getActiveAcademicYear())?.id))?.teacherId
  const save = async () => await clashAnswer({ id: session.user.id, role }, await sessionClashes(id, parsed.data.date, parsed.data.time), parsed.data.goAhead, { entityType: 'ExtraSession', entityId: id, more: { date: parsed.data.date, time: parsed.data.time } }) ?? prisma.extraSession.create({
    data: { classSectionId: id, date, time: parsed.data.time, reason: parsed.data.reason ?? null, createdById: session.user.id },
  })
  const busy = () => errorResponse('BUSY', INSTRUCTOR_BUSY, 409)
  const row = await (teacherId ? withInstructor(teacherId, save, busy) : save())
  if (row instanceof Response) return row
  await notifyMakeupSession(id, parsed.data.date, parsed.data.time, parsed.data.reason ?? null)
  return createdResponse({ id: row.id }, 'Extra session added')
}
