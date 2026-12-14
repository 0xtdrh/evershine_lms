/** The family's place in the waiting list (docs/design-waiting-list.md, batch 3). GET its children's waits · POST the times that suit, a seat in another branch, the recorded course meanwhile, or «we do not wait any more». */
import type { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { guardianOfUser } from '@/lib/accounts/engine'
import { askRecorded, entryOf, familyWaits, leaveWait, saveWaitTimes, takeElsewhere } from '@/lib/waiting/family'
import { familyStepSchema, type FamilyStep } from '@/lib/waiting/family-rules'
import { WaitingError } from '@/lib/waiting/offers'
import { answerWorkshop } from '@/lib/waiting/workshop'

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
  return f.refused ?? successResponse(await familyWaits(f.students, (await guardianOfUser(f.userId))?.id ?? null))
}

export async function POST(req: NextRequest) {
  const f = await family()
  if (f.refused) return f.refused
  const parsed = familyStepSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const v = parsed.data as FamilyStep
  const me = { entryId: v.entryId, userId: f.userId, students: f.students }
  try {
    switch (v.do) {
      case 'TIMES': return successResponse(await saveWaitTimes({ ...me, times: v.times }))
      case 'SEAT': return successResponse(await takeElsewhere({ ...me, groupId: v.groupId }))
      case 'RECORDED': return successResponse(await askRecorded(me))
      case 'WORKSHOP': return successResponse(await answerWorkshop({ id: v.workshopId, studentId: (await entryOf(v.entryId, f.students)).studentId, yes: v.coming, userId: f.userId, students: f.students }))
      case 'LEAVE': return successResponse(await leaveWait({ ...me, reason: v.reason }))
    }
  } catch (e) {
    if (e instanceof WaitingError) return errorResponse(e.code, e.message, e.status)
    console.error('[FAMILY_WAITING]', e)
    return errors.internal()
  }
}
