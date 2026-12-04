/** S308 GET /api/access/review — the 3-monthly access review list (Super Admin only). */
import { successResponse } from '@/lib/api-response'
import { accessReview } from '@/lib/staff/hr-engine'
import { staffFail } from '@/lib/staff/http'
import { superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const g = await superAdmin()
  if (g.err) return g.err
  try {
    return successResponse(await accessReview())
  } catch (e) {
    return staffFail(e)
  }
}
