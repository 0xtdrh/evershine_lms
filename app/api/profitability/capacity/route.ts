/**
 * GET /api/profitability/capacity?campusId= — rooms & seats (step 4 leftover): room hours booked of open, full / quiet days,
 * empty seats per group and the income they could still bring. RBAC business_growth:read; places follow the person.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { capacityReport } from '@/lib/capacity/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'business_growth', 'read')) return errors.forbidden()
  try {
    return successResponse(await capacityReport({ id: session.user.id, role }, request.nextUrl.searchParams.get('campusId') || null))
  } catch (e) {
    console.error('capacity failed', e)
    return errors.internal()
  }
}
