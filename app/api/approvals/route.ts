/** S2799: GET — everything that waits for this person's yes, in one list (each kind needs its own approve permission, so a family gets an empty one; his places only). */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { requestPlaces } from '@/lib/places/server'
import { waitingFor } from '@/lib/approvals/waiting'

export const dynamic = 'force-dynamic'
export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  return successResponse(await waitingFor(session.user, await requestPlaces(session.user)))
}
