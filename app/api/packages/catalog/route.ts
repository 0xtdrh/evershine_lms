/** Packages batch (S580): the catalog of pieces we sell to partner bodies. GET partners:read (cost only with partner_finance:read), POST partners:update. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { outcome } from '@/lib/partners/http'
import { checkPermission } from '@/lib/rbac'
import { listCatalog, saveItem } from '@/lib/packages/engine'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'partners', 'read')
  if (denied) return denied
  const rows = await listCatalog(request.nextUrl.searchParams.get('all') === '1')
  const money = checkPermission(role, 'partner_finance', 'read')
  return successResponse(money ? rows : rows.map((r) => ({ ...r, cost: null, minPrice: null })))
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'update') ?? requirePermission(session.user.role as Role, 'partner_finance', 'read')
  if (denied) return denied
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return errors.badRequest('Nothing was sent · مفيش بيانات')
  return outcome(await saveItem(null, body as never), 'Saved · اتحفظ')
}
