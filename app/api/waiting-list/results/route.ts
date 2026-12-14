/** What came out of the waiting list: GET ?days=30|90|180|365&campusId= — managers (business_growth:read), own places. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestPlaces } from '@/lib/places/server'
import { waitingResults } from '@/lib/waiting/results'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'waiting_list', 'read') ?? requirePermission(role, 'business_growth', 'read')
  if (denied) return denied
  const sp = request.nextUrl.searchParams
  return successResponse(await waitingResults(await requestPlaces(session.user, sp.get('campusId') || null), Number(sp.get('days')) || 90))
}
