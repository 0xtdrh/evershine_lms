/** Staff cancel one booking (events:delete); the paid money goes back to the family's wallet as a refund (refunds rules «EVENT»). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { cancelBooking } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'

export const POST = withMonthLock(async (_: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { error, user } = await staff('delete')
  if (error) return error
  try { return successResponse(await cancelBooking({ userId: user!.id, role: user!.role }, (await params).id), 'Cancelled') } catch (e) { return fail(e) }
})
