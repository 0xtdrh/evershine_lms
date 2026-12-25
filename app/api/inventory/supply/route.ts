/** 2-ج (S2767) «order again»: GET what is low, the open orders, the suppliers · POST { op } supplier / price / order / arrive / cancel (inventory:update). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { supplyOpSchema } from '@/lib/inventory/rules'
import { supplyBoard, supplyOp } from '@/lib/inventory/supply'

export const dynamic = 'force-dynamic'

export async function GET() {
  const g = await invGate('update')
  if (g.error) return g.error
  try { return successResponse(await supplyBoard(g.places)) } catch (e) { return invFailure(e) }
}
async function POST_(request: NextRequest) {
  const g = await invGate('update')
  if (g.error) return g.error
  const p = supplyOpSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await supplyOp(p.data, g.user, g.places)) } catch (e) { return invFailure(e) }
}
export const POST = withMonthLock(POST_)
