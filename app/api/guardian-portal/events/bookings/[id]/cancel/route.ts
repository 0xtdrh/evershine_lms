/** The family cancels its own booking inside the event's window; paid money goes back to the wallet. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { cancelBooking } from '@/lib/events/engine'
import { fail, family } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'

export const POST = withMonthLock(async (_: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { error, user, guardianId } = await family()
  if (error) return error
  try { return successResponse(await cancelBooking({ userId: user!.id, role: user!.role, guardianId }, (await params).id), 'Cancelled') } catch (e) { return fail(e) }
})
