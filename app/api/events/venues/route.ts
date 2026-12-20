/** S1246: the places directory. GET · PUT { campusId, eventSeats, eventTools, freeTimes } · POST = is this place right for these days? */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { checkVenue, saveVenue, venues } from '@/lib/events/partner-desk'

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await venues(user!)) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { campusId?: string }
    return successResponse(await saveVenue(user!, String(b.campusId ?? ''), b), 'Saved')
  } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await checkVenue(user!, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
