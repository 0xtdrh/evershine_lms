/** S2733 «we need an instructor» — teachers:update, own places. */
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { requestPlaces } from '@/lib/places/server'
import { needed } from '@/lib/teachers/needed'
import { staffFail } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'
export async function GET(req: Request) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'teachers', 'update')
  if (denied) return denied
  try { return successResponse(await needed(await requestPlaces(session.user as never, new URL(req.url).searchParams.get('campusId')))) } catch (e) { return staffFail(e) }
}
