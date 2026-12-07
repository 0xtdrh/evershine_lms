/**
 * GET /api/owner-board/launch — S446 «launch week»: the last 24 Cairo hours hour by hour (lib/launch/*). Company-wide, so only
 * people who can change the business targets (business_growth:update: Super Admin / Admin by default).
 */
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { launchWatch } from '@/lib/launch/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'business_growth', 'update')) return errors.forbidden()
  try {
    return successResponse(await launchWatch())
  } catch (e) {
    console.error('[LAUNCH_WATCH]', e)
    return errors.internal()
  }
}
