/** S308 POST /api/access/review/done — mark the review done (next one due in 90 days). */
import { successResponse } from '@/lib/api-response'
import { finishReview } from '@/lib/staff/hr-engine'
import { staffFail } from '@/lib/staff/http'
import { superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'

export async function POST() {
  const g = await superAdmin()
  if (g.err) return g.err
  try {
    return successResponse(await finishReview(g.user!.id))
  } catch (e) {
    return staffFail(e)
  }
}
