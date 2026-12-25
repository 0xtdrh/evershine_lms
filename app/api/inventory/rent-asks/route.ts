/** 2-ج (S2768): GET what families ask about the kits they rent · POST { id, yes, answer } the answer (inventory:update). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { rentAnswerSchema } from '@/lib/inventory/rules'
import { answerRentAsk, rentAsks } from '@/lib/inventory/rent'

export const dynamic = 'force-dynamic'

export async function GET() {
  const g = await invGate('update')
  if (g.error) return g.error
  try { return successResponse(await rentAsks(g.places)) } catch (e) { return invFailure(e) }
}
async function POST_(request: NextRequest) {
  const g = await invGate('update')
  if (g.error) return g.error
  const p = rentAnswerSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await answerRentAsk(p.data, g.user, g.places)) } catch (e) { return invFailure(e) }
}
export const POST = withMonthLock(POST_)
