/** GET — S2665: what the front desk wrote and waits for a manager to confirm (his places). */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { requestPlaces } from '@/lib/places/server'
import { isStopManager } from '@/lib/students/stop-rules'
import { pendingStops } from '@/lib/students/stop'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!isStopManager(session.user.role)) return errors.forbidden()
  return successResponse(await pendingStops(await requestPlaces(session.user)))
}
