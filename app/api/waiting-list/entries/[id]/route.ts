/**
 * One child in the waiting list (waiting_list permission, the entry's place).
 * GET    what happened to him in the queue (newest first)
 * PATCH  { status: 'CANCELLED', reason } out, always with a reason · { status: 'WAITING' } back to his old place in line
 *        { levelId } the level once decided · { notes }
 *        { offer: 'TAKE' | 'LEAVE' } the family's answer from a phone call
 *        { call: { outcome, note? } } the desk called the family (its log, the contact log and the customer file)
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { allowsCampus, loadPlaces } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { callSchema, logCall } from '@/lib/waiting/calls'
import { backInQueue, editEntry, leaveQueue } from '@/lib/waiting/engine'
import { answerSeat, WaitingError } from '@/lib/waiting/offers'
import { leaveText, sourceText, STAFF_LEAVE_REASONS } from '@/lib/waiting/rules'

const bodySchema = z.object({
  status: z.enum(['WAITING', 'CANCELLED']).optional(),
  reason: z.enum(STAFF_LEAVE_REASONS).optional(),
  levelId: z.string().min(1).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  offer: z.enum(['TAKE', 'LEAVE']).optional(),
  call: callSchema.optional(),
})

type Ctx = { params: Promise<{ id: string }> }

async function guard(ctx: Ctx, action: 'read' | 'update') {
  const { session, error } = await requireSession()
  if (error || !session) return { response: error! }
  const denied = requirePermission(session.user.role as Role, 'waiting_list', action)
  if (denied) return { response: denied }
  const entry = await prisma.waitingListEntry.findUnique({ where: { id: (await ctx.params).id } })
  if (!entry) return { response: errors.notFound('Waiting list entry') }
  if (!allowsCampus(await loadPlaces(session.user), entry.campusId)) return { response: errors.forbidden() }
  return { session, entry }
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const g = await guard(ctx, 'read')
  if ('response' in g) return g.response
  const events = await prisma.waitingEvent.findMany({ where: { entryId: g.entry.id }, orderBy: { createdAt: 'desc' }, take: 100 })
  const st = await prisma.student.findUnique({ where: { id: g.entry.studentId }, select: { phoneNumber: true, guardians: { select: { phoneNumber: true }, take: 1 } } })
  const names = await staffNames(events.map((e) => e.userId).filter((x): x is string => !!x))
  return successResponse({
    phone: st?.guardians[0]?.phoneNumber ?? st?.phoneNumber ?? null,
    source: sourceText(g.entry.source), left: leaveText(g.entry.leftReason),
    events: events.map((e) => ({ id: e.id, kind: e.kind, at: e.createdAt, detail: e.detail, by: e.userId ? names.get(e.userId) ?? null : null })),
  })
}

export async function PATCH(request: NextRequest, ctx: Ctx) {
  const g = await guard(ctx, 'update')
  if ('response' in g) return g.response
  const { entry, session } = g
  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const b = parsed.data

  if (b.offer) {
    try {
      return successResponse(await answerSeat({ entryId: entry.id, take: b.offer === 'TAKE', userId: session.user.id, students: null }))
    } catch (e) {
      if (e instanceof WaitingError) return errorResponse(e.code, e.message, e.status)
      console.error('[WAITING_ANSWER]', e)
      return errors.internal()
    }
  }
  if (b.call) return successResponse(await logCall({ entryId: entry.id, studentId: entry.studentId, outcome: b.call.outcome!, note: b.call.note, userId: session.user.id }))
  if (b.status === 'CANCELLED') {
    if (!b.reason) return errors.badRequest('Choose why he leaves the list · اختار سبب الخروج من القايمة')
    await leaveQueue({ id: entry.id }, b.reason, session.user.id)
  }
  if (b.status === 'WAITING') await backInQueue(entry, session.user.id)

  if (b.levelId) {
    const level = await prisma.level.findUnique({ where: { id: b.levelId }, select: { subjectId: true } })
    if (!level || level.subjectId !== entry.subjectId) return errors.badRequest('This level does not belong to the entry\'s course')
  }
  return successResponse(await editEntry(entry.id, { levelId: b.levelId, notes: b.notes }))
}
