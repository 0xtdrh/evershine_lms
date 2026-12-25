/**
 * The family's events page: GET = events that suit at least one child + the family's bookings;
 * POST { eventId, people: [{ memberId? | studentId? }], adults?, photoConsent?, termsAccepted?, permission?, shipping? } = book (a camp: each child's `days`).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { book, familyEvents } from '@/lib/events/engine'
import { fail, family } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

export async function GET() {
  const { error, guardianId } = await family()
  if (error) return error
  try {
    const [main, parties, volunteering, special] = await Promise.all([
      familyEvents(guardianId!), (await import('@/lib/events/private')).familyParties(guardianId!), (await import('@/lib/events/crew')).familyVolunteering(guardianId!), (await import('@/lib/events/special-settings')).specialSettings(),
    ])
    return successResponse({ ...main, parties, volunteering, googleUrl: special.googleUrl })
  } catch (e) { return fail(e) }
}

const body = z.object({
  eventId: z.string().min(1).max(40),
  people: z.array(z.object({ memberId: z.string().max(40).optional().nullable(), studentId: z.string().max(40).optional().nullable(), days: z.array(z.string().max(10)).max(60).nullish() })).min(1).max(8),
  adults: z.number().int().min(0).max(6).optional(),
  photoConsent: z.boolean().optional().nullable(),
  termsAccepted: z.boolean().optional(),
  /** batch 4: the sponsor may contact this family */
  partnerOk: z.boolean().optional(),
  /** S1402 / S1403: pay the children's seats from the family's pass / gift ticket */
  passId: z.string().max(40).nullish(),
  permission: z.object({ emergency: z.string().trim().max(20) }).nullish(),
  shipping: z.object({ address: z.string().trim().max(300), phone: z.string().trim().max(20).nullish() }).nullish(),
})

async function POST_(req: NextRequest) {
  const { error, user, guardianId } = await family()
  if (error) return error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try {
    return createdResponse(await book({
      eventId: v.data.eventId, guardianId: guardianId!, people: v.data.people.map((p) => ({ memberId: p.memberId ?? null, studentId: p.studentId ?? null, name: '', days: p.days ?? null })),
      permission: v.data.permission ?? null, shipping: v.data.shipping ? { address: v.data.shipping.address ?? '', phone: v.data.shipping.phone ?? null } : null,
      adults: v.data.adults ?? 0, source: 'FAMILY', channel: 'PORTAL', photoConsent: v.data.photoConsent ?? null, termsAccepted: !!v.data.termsAccepted, partnerOk: v.data.partnerOk ?? null, passId: v.data.passId ?? null, byUserId: user!.id,
    }), 'Booked')
  } catch (e) { return fail(e) }
}
export const POST = withOnce(withMonthLock(POST_), async () => !(await family()).error)
