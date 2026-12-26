/** KITS STAGE 1: GET = pieces of counted items per place (?campusId&itemId&low=1); POST = receive / use / damaged / lost / move / set the count. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { stockMoveSchema } from '@/lib/inventory/rules'
import { listStock, stockMove } from '@/lib/inventory/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const g = await invGate('read')
  if (g.error) return g.error
  try { return successResponse(await listStock(g.places, { campusId: q.get('campusId') || undefined, itemId: q.get('itemId') || undefined, low: q.get('low') === '1' })) } catch (e) { return invFailure(e) }
}

export async function POST(request: NextRequest) {
  const g = await invGate('update')
  if (g.error) return g.error
  const p = stockMoveSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await stockMove(p.data, g.user, g.places)) } catch (e) { return invFailure(e) }
}
