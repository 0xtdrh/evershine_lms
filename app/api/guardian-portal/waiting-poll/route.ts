/** «جاهزين تبدأوا؟» — the family's side. GET the open questions of its children · POST { pollId, studentId, picks } ([] = no time suits). */
import type { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { WaitingError } from '@/lib/waiting/offers'
import { answerPoll, familyPolls } from '@/lib/waiting/polls'
import { pollAnswerSchema, type PollAnswerInput } from '@/lib/waiting/times-rules'

export const dynamic = 'force-dynamic'

/** the children this parent answers for (X13: REQUESTS is on), or the refusal */
async function family() {
  const { session, error } = await requireSession()
  if (error || !session) return { refused: error! }
  if (session.user.role !== 'PARENT' && session.user.role !== 'GUARDIAN') return { refused: errors.forbidden() }
  return { userId: session.user.id, students: (await getChildrenForGuardianUser(session.user.id, 'REQUESTS')).map((c) => c.id) }
}

export async function GET() {
  const f = await family()
  return f.refused ?? successResponse(await familyPolls(f.students))
}

export async function POST(req: NextRequest) {
  const f = await family()
  if (f.refused) return f.refused
  const parsed = pollAnswerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    return successResponse(await answerPoll({ ...(parsed.data as PollAnswerInput), userId: f.userId, students: f.students }))
  } catch (e) {
    if (e instanceof WaitingError) return errorResponse(e.code, e.message, e.status)
    console.error('[FAMILY_WAITING_POLL]', e)
    return errors.internal()
  }
}
