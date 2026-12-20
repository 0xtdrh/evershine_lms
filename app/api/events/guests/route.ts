/** S1331: the guests to follow up in the person's places (hot first), or one event's children + what the event brought (?eventId=). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { guestList, guestReport, sweepGuests } from '@/lib/events/guest-staff'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  const eventId = req.nextUrl.searchParams.get('eventId')
  try {
    await sweepGuests().catch(() => null)
    const [list, report] = await Promise.all([guestList(user!, { eventId }), eventId ? guestReport(user!, eventId) : null])
    return successResponse({ list, report })
  } catch (e) { return fail(e) }
}
