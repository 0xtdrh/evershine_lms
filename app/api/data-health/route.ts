/**
 * GET /api/data-health — 2026-10-18 problems in the data with links to fix them (audit_logs:read; places-limited).
 * ?desk=1 — S337 (owner 4/12): only the front desk's «fix» list (students:update is enough); &fresh=1 checks again now.
 */

import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { dataHealth, deskFixList } from '@/lib/health/checks'
import { forgetCached } from '@/lib/cache/ttl'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  const q = new URL(request.url).searchParams
  if (q.get('desk') === '1') {
    if (!role || !checkPermission(role, 'students', 'update')) return errors.forbidden()
    if (q.get('fresh') === '1') forgetCached(`desk-fix:${session.user.id}`)
    return successResponse(await deskFixList({ id: session.user.id, role }))
  }
  if (!role || !checkPermission(role, 'audit_logs', 'read')) return errors.forbidden()
  return successResponse(await dataHealth({ id: session.user.id, role }))
}
