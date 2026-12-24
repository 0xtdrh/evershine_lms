/**
 * KITS STAGE 1 (owner decision 2): sell or rent a unit to a child = a NORMAL invoice (paid through the usual payment /
 * wallet). Closed when the item has no price (decision 3). inventory:update + fees:create.
 */
import type { Role } from '@prisma/client'
import { NextRequest } from 'next/server'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { checkPermission } from '@/lib/rbac'
import { sellSchema } from '@/lib/inventory/rules'
import { sellUnit } from '@/lib/inventory/counts'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await invGate('update')
  if (g.error) return g.error
  if (!checkPermission(g.user.role as Role, 'fees', 'create')) return errors.forbidden()
  const p = sellSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return createdResponse(await sellUnit((await params).id, p.data, g.user, g.places)) } catch (e) { return invFailure(e) }
}
