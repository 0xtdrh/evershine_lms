/** The Friday board: GET ?campusId=&friday= — this week against the one before (business_growth:read, the person's places). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { fail, worker } from '@/lib/work/http'
import { canSeeBusiness } from '@/lib/business/engine'
import { requestPlaces } from '@/lib/places/server'
import { fridayBoard } from '@/lib/weekly/engine'
import { realDay } from '@/lib/validation/day'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  if (!canSeeBusiness(user!.role as never)) return errors.forbidden()
  try {
    const sp = request.nextUrl.searchParams, friday = sp.get('friday')
    return successResponse(await fridayBoard(user!, await requestPlaces(user!, sp.get('campusId') || null), friday ? realDay().parse(friday) : undefined))
  } catch (e) { return fail(e) }
}
