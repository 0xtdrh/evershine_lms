/** Incomplete groups of the last 6 months: how many were saved and how (group_gathering:read, the person's places). */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestPlaces } from '@/lib/places/server'
import { addDays, cairoYmd, ymdKey } from '@/lib/dates/cairo'
import { gatheringReport } from '@/lib/groups/gather-join'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'group_gathering', 'read')
  if (denied) return denied
  try {
    const places = await requestPlaces(session.user as never, req.nextUrl.searchParams.get('campusId'))
    return successResponse(await gatheringReport(places.all ? null : places.campusIds, ymdKey(addDays(cairoYmd(), -183))))
  } catch (e) { console.error('[GATHERING_REPORT]', e); return errors.internal() }
}
