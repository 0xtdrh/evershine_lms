/** Money a body paid for its private event, or what we gave back (fees:create, checked in the engine). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { addHostPayment, mayTakeHostMoney } from '@/lib/events/private'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

async function POST_(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await addHostPayment(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
export const POST = withOnce(withMonthLock(POST_), ({ user, params }) => mayTakeHostMoney(user, params.id))
