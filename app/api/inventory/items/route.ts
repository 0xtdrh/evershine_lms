/** KITS STAGE 1: GET = the catalogue (?all=1 with switched-off items); POST = a new item (inventory:create). */
import { NextRequest } from 'next/server'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { itemSchema } from '@/lib/inventory/rules'
import { listItems, saveItem } from '@/lib/inventory/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const g = await invGate('read')
  if (g.error) return g.error
  try { return successResponse(await listItems({ all: request.nextUrl.searchParams.get('all') === '1', places: g.places })) } catch (e) { return invFailure(e) }
}

export async function POST(request: NextRequest) {
  const g = await invGate('create')
  if (g.error) return g.error
  const p = itemSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return createdResponse(await saveItem(p.data, g.user.id)) } catch (e) { return invFailure(e) }
}
