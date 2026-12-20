/**
 * The family's events page: GET = events that suit at least one child + the family's bookings;
 * POST { eventId, people: [{ memberId? | studentId? }], adults?, photoConsent?, termsAccepted? } = book.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { book, familyEvents } from '@/lib/events/engine'
import { fail, family } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'

export async function GET() {
  const { error, guardianId } = await family()
  if (error) return error
  try { return successResponse(await familyEvents(guardianId!)) } catch (e) { return fail(e) }
}

const body = z.object({
  eventId: z.string().min(1).max(40),
  people: z.array(z.object({ memberId: z.string().max(40).optional().nullable(), studentId: z.string().max(40).optional().nullable() })).min(1).max(8),
  adults: z.number().int().min(0).max(6).optional(),
  photoConsent: z.boolean().optional().nullable(),
  termsAccepted: z.boolean().optional(),
})

export const POST = withMonthLock(async (req: NextRequest) => {
  const { error, user, guardianId } = await family()
  if (error) return error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try {
    return createdResponse(await book({
      eventId: v.data.eventId, guardianId: guardianId!, people: v.data.people.map((p) => ({ memberId: p.memberId ?? null, studentId: p.studentId ?? null, name: '' })),
      adults: v.data.adults ?? 0, source: 'FAMILY', channel: 'PORTAL', photoConsent: v.data.photoConsent ?? null, termsAccepted: !!v.data.termsAccepted, byUserId: user!.id,
    }), 'Booked')
  } catch (e) { return fail(e) }
})
