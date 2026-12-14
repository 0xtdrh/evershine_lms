/**
 * Incomplete group at month end (owner 13/12) — the family's side.
 * GET  — seats offered to the children + their groups that are being completed (no invoice yet)
 * PUT  the times that suit (or «none suits») in the vote of two groups that join
 * POST — take the seat (or give it to a sibling who waits too), «this time does not suit» with the times that do, or «not
 *        interested» = out of the list (a parent whose REQUESTS are on for that child, X13)
 */

import { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { answerOffer, familyGathering, GatherError } from '@/lib/groups/gathering'
import { answerVote, familyVotes } from '@/lib/groups/gather-join'
import { answerSchema, type AnswerInput } from '@/lib/groups/gather-join-rules'
import { seatAnswerSchema, type SeatAnswer } from '@/lib/waiting/family-rules'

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
  const parsed = seatAnswerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    const v = parsed.data as SeatAnswer
    const me = { userId: session.user.id, students: await mayAnswerFor(session.user.id) }
    const done = await answerOffer({ ...v, ...me })
    if (!v.take && v.no === 'TIME' && v.times) await (await import('@/lib/waiting/family')).timesAfterNo({ offerId: v.offerId, times: v.times, ...me })
    return successResponse(done)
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
