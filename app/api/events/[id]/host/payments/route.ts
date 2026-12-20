/** Money a body paid for its private event, or what we gave back (fees:create, checked in the engine). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { addHostPayment } from '@/lib/events/private'
import { withMonthLock } from '@/lib/month-close/with-lock'

export const POST = withMonthLock(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await addHostPayment(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
})
