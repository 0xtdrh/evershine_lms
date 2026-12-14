/**
 * GET /api/locked-lessons(?month=YYYY-MM) — S966 + S970 (owner 14/12), office only (who may record fees), own places:
 * without `month` the students whose lessons are closed or close within 3 days; with it, that month in numbers.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { requestPlaces } from '@/lib/places/server'
import { deskLocks, lockMonth } from '@/lib/fees-extra/lock-desk'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'fees', 'create')) return errors.forbidden()
  const places = await requestPlaces(session.user)
  const month = request.nextUrl.searchParams.get('month')
  if (month !== null) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return errors.badRequest('Choose a month · اختار الشهر')
    return successResponse(await lockMonth(places, month))
  }
  return successResponse({ rows: await deskLocks(places) })
}
