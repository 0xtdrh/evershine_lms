/** S1402 / S1403: the family's events passes and gift tickets. GET · POST { action: BUY, packKey } | { action: GIFT, eventId, forName, message? } */
import { publicOrigin } from '@/lib/http/origin'
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { fail, family } from '@/lib/events/http'
import { EventsError } from '@/lib/events/engine'
import { buyGift, buyPass, familyPasses } from '@/lib/events/passes'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

export async function GET() {
  const { error, guardianId } = await family()
  if (error) return error
  try { return successResponse(await familyPasses(guardianId!)) } catch (e) { return fail(e) }
}
async function POST_(req: NextRequest) {
  const { error, user, guardianId } = await family()
  if (error) return error
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { action?: string }
    if (b.action === 'BUY') return createdResponse(await buyPass(guardianId!, user!.id, b))
    if (b.action === 'GIFT') return createdResponse(await buyGift(guardianId!, user!.id, b, publicOrigin(req.headers, req.nextUrl.origin, process.env)))
    throw new EventsError('INVALID', 'Unknown action · إجراء مش معروف')
  } catch (e) { return fail(e) }
}
export const POST = withOnce(withMonthLock(POST_), async () => !(await family()).error)
