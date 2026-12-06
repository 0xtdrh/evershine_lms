/**
 * DELETE /api/guardian-portal/family/bookings/[id] — six phases 1-B: the family cancels a booking (nothing paid yet).
 * POST   { action: 'TAKE_SEAT' } — registration د6 S421: the family takes the seat offered to it from the group's queue.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { cancelByFamily, takeQueueOffer } from '@/lib/bookings/engine'
import { bookingError } from '@/lib/bookings/http'

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const f = await familySession()
  if (f.error) return f.error
  try {
    await cancelByFamily(f.guardian.id, (await params).id)
    return successResponse({ ok: true })
  } catch (e) {
    return bookingError(e)
  }
}

const takeSchema = z.object({ action: z.literal('TAKE_SEAT') })

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const f = await familySession()
  if (f.error) return f.error
  const parsed = takeSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    return successResponse(await takeQueueOffer(f.guardian.id, (await params).id, f.session.user.id))
  } catch (e) {
    return bookingError(e)
  }
}
