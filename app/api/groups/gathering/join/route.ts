/**
 * «Wait and join» (owner 13/12, secretary too) + the families' vote on the time (docs/design-incomplete-groups.md pieces 2 + 3).
 * POST { action: PLAN, groupId, withId } · { action: UNDO, groupId } · { action: PROPOSE, groupId, extra?, drop? }  (group_gathering:update)
 * PUT  a family's answer written down after a phone call (same permission, the group's place)
 */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { canSeeGroup } from '@/lib/places/server'
import { GatherError } from '@/lib/groups/gathering'
import { answerVote, planJoin, proposeTimes, undoJoin } from '@/lib/groups/gather-join'
import { answerSchema, joinActionSchema, type AnswerInput, type ProposeInput } from '@/lib/groups/gather-join-rules'

const fail = (e: unknown) => {
  if (e instanceof GatherError) return errorResponse(e.code, e.message, e.status)
  console.error('[GATHERING_JOIN]', e)
  return errors.internal()
}

async function staff() {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const denied = requirePermission(session.user.role as Role, 'group_gathering', 'update')
  return denied ? { error: denied } : { session }
}

export async function POST(req: NextRequest) {
  const { session, error } = await staff()
  if (error) return error
  const parsed = joinActionSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const b = parsed.data
  if (!(await canSeeGroup(session.user, b.groupId))) return errors.notFound('Group')
  try {
    if (b.action === 'PLAN') return successResponse(await planJoin(session.user, b.groupId, b.withId))
    if (b.action === 'UNDO') return successResponse(await undoJoin(session.user, b.groupId, checkPermission(session.user.role as Role, 'group_start', 'delete')))
    return successResponse(await proposeTimes(b.groupId, { extra: b.extra as ProposeInput['extra'], drop: b.drop }))
  } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest) {
  const { session, error } = await staff()
  if (error) return error
  const parsed = answerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const t = await prisma.groupGathering.findUnique({ where: { id: parsed.data.gatheringId }, select: { groupId: true } })
  if (!t || !(await canSeeGroup(session.user, t.groupId))) return errors.notFound('Group')
  try {
    return successResponse(await answerVote({ ...(parsed.data as AnswerInput), userId: session.user.id, students: null }))
  } catch (e) { return fail(e) }
}
