/** GET /api/pickup/desk — S638 the front desk's pickup list of today (waiting first). attendance:read, places-limited. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { requestPlaces } from '@/lib/places/server'
import { deskList } from '@/lib/pickup/engine'
import { pickupStaff } from '@/lib/pickup/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const s = await pickupStaff('read')
  if ('error' in s) return s.error
  const places = await requestPlaces(s.user, request.nextUrl.searchParams.get('campusId'))
  return successResponse(await deskList(places, s.user.role))
}
