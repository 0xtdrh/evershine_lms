/** 2-ج (S2766): POST = one scan in the «out / in» mode (inventory:read; the rules decide) · PUT = a code we do not know → a new item with its supplier and price (inventory:create). */
import { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { newItemSchema, scanSchema } from '@/lib/inventory/rules'
import { newFromScan, scan } from '@/lib/inventory/supply'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const g = await invGate('read')
  if (g.error) return g.error
  const p = scanSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await scan(p.data, g.user, g.places)) } catch (e) { return invFailure(e) }
}
export async function PUT(request: NextRequest) {
  const g = await invGate('create')
  if (g.error) return g.error
  const p = newItemSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return createdResponse(await newFromScan(p.data, g.user, g.places)) } catch (e) { return invFailure(e) }
}
