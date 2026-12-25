/** G2: GET ?campusId=&from=&to= — the groups race in a branch (average points per child), gamification:read + the branch in the person's places. */
import { isRealDay } from '@/lib/validation/day'
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { requestPlaces } from '@/lib/places/server'
import { cairoToday } from '@/lib/dates/cairo'
import { race } from '@/lib/nova/challenges'
import { thisWeek } from '@/lib/nova/challenges-rules'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'read')) return errors.forbidden()
  const q = req.nextUrl.searchParams
  const p = await requestPlaces(session.user as never)
  const campusId = q.get('campusId') || (p.all ? '' : p.campusIds[0] ?? '')
  if (!campusId) return successResponse({ rows: [] })
  if (!p.all && !p.campusIds.includes(campusId)) return errors.forbidden()
  const w = thisWeek(cairoToday())
  const ok = (d: string | null) => d && isRealDay(d)
  return successResponse({ rows: await race(campusId, ok(q.get('from')) ? q.get('from')! : w.from, ok(q.get('to')) ? q.get('to')! : w.to), from: w.from, to: w.to })
}
