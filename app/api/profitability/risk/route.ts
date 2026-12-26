/**
 * GET /api/profitability/risk — S1720 / S1724 (owner 21/12): the groups red / yellow NOW (the daily loss check, lib/loss),
 * inside the person's places. Counts only (students, break-even) — no money, so a branch manager sees it too.
 * RBAC business_growth:read.
 */
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { loadPlaces } from '@/lib/places/server'
import { riskGroups } from '@/lib/loss/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'business_growth', 'read')) return errors.forbidden()
  try {
    return successResponse({ groups: await riskGroups(await loadPlaces({ id: session.user.id, role })) })
  } catch (e) {
    console.error('profitability risk failed', e)
    return errors.internal()
  }
}
