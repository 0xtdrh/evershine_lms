/**
 * Incomplete group at month end (owner 13/12) — the family's side.
 * GET  — seats offered to the children + their groups that are being completed (no invoice yet)
 * PUT  the times that suit (or «none suits») in the vote of two groups that join
 * POST { offerId, take } — take the seat or leave it (a parent whose REQUESTS are on for that child, X13)
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { answerOffer, familyGathering, GatherError } from '@/lib/groups/gathering'
import { answerVote, familyVotes } from '@/lib/groups/gather-join'
import { answerSchema, type AnswerInput } from '@/lib/groups/gather-join-rules'

export const dynamic = 'force-dynamic'

const isFamily = (role: string) => role === 'PARENT' || role === 'GUARDIAN'
const mayAnswerFor = async (userId: string) => (await getChildrenForGuardianUser(userId, 'REQUESTS')).map((c) => c.id)

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!isFamily(session.user.role)) return errors.forbidden()
  const [all, may] = await Promise.all([getChildrenForGuardianUser(session.user.id), mayAnswerFor(session.user.id)])
  const [v, votes] = await Promise.all([familyGathering(all.map((c) => c.id)), familyVotes(may)])
  return successResponse({ ...v, votes, offers: v.offers.filter((o) => may.includes(o.studentId)) })
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!isFamily(session.user.role)) return errors.forbidden()
  const parsed = z.object({ offerId: z.string().min(5).max(40), take: z.boolean() }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    return successResponse(await answerOffer({ ...parsed.data, userId: session.user.id, students: await mayAnswerFor(session.user.id) }))
  } catch (e) {
    if (e instanceof GatherError) return errorResponse(e.code, e.message, e.status)
    console.error('[FAMILY_GATHERING]', e)
    return errors.internal()
  }
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!isFamily(session.user.role)) return errors.forbidden()
  const parsed = answerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    return successResponse(await answerVote({ ...(parsed.data as AnswerInput), userId: session.user.id, students: await mayAnswerFor(session.user.id) }))
  } catch (e) {
    if (e instanceof GatherError) return errorResponse(e.code, e.message, e.status)
    console.error('[FAMILY_VOTE]', e)
    return errors.internal()
  }
}
