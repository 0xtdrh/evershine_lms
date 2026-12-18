/** 10-ب: education statistics of the person's places. GET ?campusId&levelId&groupId (education_stats:read). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { educationStats } from '@/lib/education/engine'
import { eduUser } from '@/lib/education/http'
import { loadPlaces, onePlace } from '@/lib/places/server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await eduUser('read')
  if (error) return error
  try {
    const sp = request.nextUrl.searchParams
    const p = await loadPlaces(user!)
    const campusId = sp.get('campusId') ? onePlace(p, sp.get('campusId')) : null
    if (sp.get('campusId') && !campusId) return errors.forbidden()
    const r = await educationStats(user!, { campusId, levelId: sp.get('levelId'), groupId: sp.get('groupId'), partnerId: sp.get('partnerId') }, p)
    return successResponse({ ...r, canSettings: checkPermission(user!.role as never, 'education_stats', 'update'), canExport: checkPermission(user!.role as never, 'education_stats', 'export') })
  } catch (e) { console.error('[EDU_STATS]', e); return errors.internal() }
}
