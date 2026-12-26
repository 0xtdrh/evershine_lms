/** S2772: GET ?days — course ratings of the places I see (ratings:read). */
import { NextRequest } from 'next/server'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { ratingBoard } from '@/lib/course-rating/engine'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'ratings', 'read')
  if (denied) return denied
  return successResponse(await ratingBoard({ id: session.user.id, role: session.user.role, campusId: session.user.campusId }, Number(request.nextUrl.searchParams.get('days')) || 180))
}
