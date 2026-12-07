/** GET /api/finance/where?from&to&campusId — FIN-3: where every pound of the period came from and went, and where the money is now. */

import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeFinance, whereMoney } from '@/lib/finance/engine'
import { isDay } from '@/lib/http/query'

export const dynamic = 'force-dynamic'
// a REAL day only: «2026-99-99» passed the old pattern and crashed the page (night hunt 7/12)
const DATE = { test: isDay }

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !canSeeFinance(role)) return errors.forbidden()
  const sp = request.nextUrl.searchParams
  const d = (k: string) => (DATE.test(sp.get(k) ?? '') ? sp.get(k) : null)
  return successResponse(await whereMoney({ id: session.user.id, role }, { from: d('from'), to: d('to'), campusId: sp.get('campusId') || null }))
}
