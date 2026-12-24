/** KITS STAGE 1: GET = the overview numbers + the places (with their kits mode) for the inventory page. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { invFailure, invGate } from '@/lib/inventory/http'
import { overview } from '@/lib/inventory/overview'
import { instructorOptions, placesWithMode } from '@/lib/inventory/schedule'
import { canManage, invSettings } from '@/lib/inventory/engine'
import { checkPermission } from '@/lib/rbac'
import { loadPlaces } from '@/lib/places/server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const g = await invGate('read', { campusId: request.nextUrl.searchParams.get('campusId') })
  if (g.error) return g.error
  try {
    const mine = await loadPlaces(g.user)
    const [numbers, places, s, staff] = await Promise.all([overview(g.places), placesWithMode(mine), invSettings(), g.user.role === 'TEACHER' ? [] : instructorOptions(mine)])
    return successResponse({ numbers, places, staff, selfCheckout: s.teacherSelfCheckout, teacher: g.user.role === 'TEACHER', manage: await canManage(g.user), approve: checkPermission(g.user.role as never, 'inventory', 'approve') })
  } catch (e) { return invFailure(e) }
}
