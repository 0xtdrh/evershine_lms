/** KITS STAGE 1: PATCH = change an item (inventory:update). Switching it off = isActive false (nothing is deleted). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { itemSchema } from '@/lib/inventory/rules'
import { saveItem } from '@/lib/inventory/engine'

export const dynamic = 'force-dynamic'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await invGate('update')
  if (g.error) return g.error
  const p = itemSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await saveItem(p.data, g.user.id, (await params).id)) } catch (e) { return invFailure(e) }
}
