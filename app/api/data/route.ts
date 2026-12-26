/**
 * GET /api/data — phase 6: the tables this person may export / import (Import & Export centre, screen buttons).
 */

import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { DATASETS, exchangeRights } from '@/lib/data-exchange/registry'
import { isModuleOn } from '@/lib/platform/settings'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role) return errors.forbidden()
  const can = (r: Parameters<typeof checkPermission>[1], a: Parameters<typeof checkPermission>[2]) => checkPermission(role, r, a)
  const off = new Set<string>()
  for (const m of new Set(DATASETS.map((d) => d.module).filter((x): x is 'inventory' => !!x))) if (!(await isModuleOn(m))) off.add(m)
  return successResponse(DATASETS.filter((d) => !d.module || !off.has(d.module)).map((d) => ({ key: d.key, ...exchangeRights(d, can, role) })).filter((x) => x.export || x.import))
}
