/** Packages batch: change one catalog piece (price, lowest price, cost, on / off). partners:update + partner_finance:read. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { outcome } from '@/lib/partners/http'
import { saveItem } from '@/lib/packages/engine'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'update') ?? requirePermission(session.user.role as Role, 'partner_finance', 'read')
  if (denied) return denied
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return errors.badRequest('Nothing was sent · مفيش بيانات')
  return outcome(await saveItem((await params).id, body as never), 'Saved · اتحفظ')
}
