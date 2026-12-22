/** «Continue in a group» (owner 21/12): the family's cards. GET · POST { action: BOOK, ids, groupId?, campusId? } | { action: NO, ids, reason, note? } | { action: TRIAL | CALL, id } */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, family } from '@/lib/events/http'
import { EventsError } from '@/lib/events/engine'
import { bookGo, declineGo, familyGo, trialGo } from '@/lib/events/go'
import { withMonthLock } from '@/lib/month-close/with-lock'

const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 8) : [])
export async function GET() {
  const { error, guardianId } = await family()
  if (error) return error
  try { return successResponse(await familyGo(guardianId!)) } catch (e) { return fail(e) }
}
export const POST = withMonthLock(async (req: NextRequest) => {
  const { error, guardianId } = await family()
  if (error) return error
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { action?: string; ids?: unknown; id?: string; groupId?: string | null; campusId?: string | null; reason?: string; note?: string | null }
    if (b.action === 'BOOK' && ids(b.ids).length) return successResponse(await bookGo(guardianId!, { ids: ids(b.ids), groupId: b.groupId ?? null, campusId: b.campusId ?? null }))
    if (b.action === 'NO' && ids(b.ids).length && b.reason) return successResponse(await declineGo(guardianId!, { ids: ids(b.ids), reason: b.reason, note: b.note }))
    if ((b.action === 'TRIAL' || b.action === 'CALL') && b.id) return successResponse(await trialGo(guardianId!, b.id, b.action === 'CALL'))
    throw new EventsError('INVALID', 'Unknown action · إجراء مش معروف')
  } catch (e) { return fail(e) }
})
