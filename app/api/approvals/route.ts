/** S2799: GET — everything that waits for this person's yes, in one list (each kind needs its own approve permission; his places only). */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { isStopManager } from '@/lib/students/stop-rules'
import { requestPlaces } from '@/lib/places/server'
import { waitingFor } from '@/lib/approvals/waiting'

export const dynamic = 'force-dynamic'
export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!isStopManager(session.user.role) && !(['expenses', 'refunds', 'payment_voids', 'leaves'] as const).some((r) => checkPermission(session.user.role as never, r, 'approve'))) return errors.forbidden()
  return successResponse(await waitingFor(session.user, await requestPlaces(session.user)))
}
