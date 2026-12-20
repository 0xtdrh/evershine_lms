/** The family rates an event it came to (once, within 14 days of its close); 2 or less opens a complaint. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { rateBooking } from '@/lib/events/engine'
import { fail, family } from '@/lib/events/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user, guardianId } = await family()
  if (error) return error
  try { return successResponse(await rateBooking({ userId: user!.id, guardianId: guardianId! }, (await params).id, await req.json().catch(() => null)), 'Thank you') } catch (e) { return fail(e) }
}
