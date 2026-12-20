/** Cancel a whole event: every booking cancelled, paid money back to the families' wallets. events:delete */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { cancelEvent } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'

const body = z.object({ reason: z.string().trim().min(3).max(300) })

export const POST = withMonthLock(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { error, user } = await staff('delete')
  if (error) return error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.badRequest('Write the reason · اكتب السبب')
  try { return successResponse(await cancelEvent(user!, (await params).id, v.data.reason), 'Cancelled') } catch (e) { return fail(e) }
})
