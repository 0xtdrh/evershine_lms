/**
 * L5: the group's online class link — GET (?date= → + that day's own link) / PATCH { url } or { date, sessionUrl }
 * (instructor and managers; not secretaries). Empty = not online / no own link that day (a02 M1 batch 6: SessionMeetingLink).
 */

import { isRealDay } from '@/lib/validation/day'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { canManageGroupLessons } from '@/lib/lms/engine'
import { cleanMeetingUrl } from '@/lib/online/rules'
import { sessionModeOn } from '@/lib/delivery/session-modes'

async function guard(id: string) {
  const { session, error } = await requireSession()
  if (error || !session) return { err: error! }
  if (!(await canManageGroupLessons({ id: session.user.id, role: session.user.role as Role, campusId: session.user.campusId }, id))) return { err: errors.forbidden() }
  return {}
}

const DAY = { test: isRealDay }

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const g = await guard(id)
  if (g.err) return g.err
  const row = await prisma.classSection.findUnique({ where: { id }, select: { onlineMeetingUrl: true, deliveryMode: true, scheduleSlots: true } })
  const date = new URL(req.url).searchParams.get('date')
  const day = date && DAY.test(date) ? await prisma.sessionMeetingLink.findUnique({ where: { classSectionId_date: { classSectionId: id, date: new Date(`${date}T00:00:00Z`) } }, select: { url: true } }) : null
  // S30: a branch group does not need the link on screen — only an online / hybrid group, an online session that day,
  // or a student who attends online (the screen keeps a small «online link» button for the rest). Old rule kept (lib/online/engine):
  // a group with a link and no way set on its times IS an online class, so its link stays shown.
  const hasWays = Array.isArray(row?.scheduleSlots) && (row!.scheduleSlots as { mode?: string }[]).some((x) => x.mode && x.mode !== 'BRANCH')
  const okDay = !!date && DAY.test(date)
  const needed = !!day || (row?.deliveryMode ?? 'PHYSICAL') !== 'PHYSICAL' || (!!row?.onlineMeetingUrl && !hasWays)
    || (okDay && (await sessionModeOn(id, date!)) !== 'BRANCH')
    || (okDay && (await prisma.studentSessionMode.count({ where: { classSectionId: id, date: new Date(`${date}T00:00:00Z`), mode: 'ONLINE' } })) > 0)
    || (await prisma.studentEnrollment.count({ where: { classSectionId: id, status: 'ACTIVE', deliveryMode: { not: 'PHYSICAL' } } })) > 0
  return successResponse({ url: row?.onlineMeetingUrl ?? null, sessionUrl: day?.url ?? null, needed })
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const g = await guard(id)
  if (g.err) return g.err
  const body = (await req.json().catch(() => null)) as { url?: string | null; date?: string; sessionUrl?: string | null } | null
  if (body?.date !== undefined) {
    if (!DAY.test(String(body.date))) return errors.badRequest('Pick a day')
    const c = cleanMeetingUrl(body.sessionUrl ?? null)
    if (!c.ok) return errors.badRequest(c.message ?? 'The link is not valid')
    const where = { classSectionId_date: { classSectionId: id, date: new Date(`${body.date}T00:00:00Z`) } }
    if (!c.url) await prisma.sessionMeetingLink.deleteMany({ where: where.classSectionId_date })
    else await prisma.sessionMeetingLink.upsert({ where, create: { ...where.classSectionId_date, url: c.url }, update: { url: c.url } })
    return successResponse({ sessionUrl: c.url })
  }
  const c = cleanMeetingUrl(body?.url ?? null)
  if (!c.ok) return errors.badRequest(c.message ?? 'The link is not valid')
  await prisma.classSection.update({ where: { id }, data: { onlineMeetingUrl: c.url } })
  return successResponse({ url: c.url })
}
