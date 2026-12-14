/** «Seats we are missing» on the manager's home: the queues that make a group now. Business_growth:read, own places; the income too. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestPlaces } from '@/lib/places/server'
import { checkPermission } from '@/lib/rbac'
import { waitingNeeds } from '@/lib/waiting/results'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'waiting_list', 'read') ?? requirePermission(role, 'business_growth', 'read')
  if (denied) return denied
  return successResponse(await waitingNeeds(await requestPlaces(session.user, request.nextUrl.searchParams.get('campusId') || null), checkPermission(role, 'fees', 'read')))
}
