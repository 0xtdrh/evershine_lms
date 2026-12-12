/**
 * S904–S910 (owner 12/12): «lessons & updates» of a recorded course.
 * GET ?levelId= — the newest version's lessons with their release moment (S908) + what «move everyone» would do (S910). recorded_courses:read
 * PUT { sessionId, day: 'YYYY-MM-DD' | null, time: 'HH:MM' } — a lesson's release moment in Cairo time (S905). recorded_courses:update
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { recordedError, recordedUser } from '@/lib/recorded/http'
import { checkPermission } from '@/lib/rbac'
import { loadPlaces } from '@/lib/places/server'
import { movePreview, releaseSchedule, setRelease } from '@/lib/recorded/release-engine'
import { cairoMoment } from '@/lib/recorded/release'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const u = await recordedUser('read')
  if ('error' in u) return u.error
  const levelId = request.nextUrl.searchParams.get('levelId')
  if (!levelId) return errors.badRequest('levelId is required · اختار الكورس')
  try {
    const [schedule, preview, places] = await Promise.all([releaseSchedule(levelId), movePreview(levelId), loadPlaces(u.user as never)])
    // the screen shows the date fields / the move button only to someone the PUT / POST will accept
    const canEdit = places.all && checkPermission(u.user.role as never, 'recorded_courses', 'update')
    return successResponse({ ...schedule, preview, canEdit })
  } catch (e) { return recordedError(e) }
}

const schema = z.object({ sessionId: z.string().min(1).max(40), day: z.string().max(10).nullable(), time: z.string().max(5).optional() })

export async function PUT(request: NextRequest) {
  const u = await recordedUser('update')
  if ('error' in u) return u.error
  // like the catalogue: a course is company-wide, so changing it needs every place (the front desk renews, it does not edit)
  if (!(await loadPlaces(u.user as never)).all) return errors.forbidden('The course needs every place · الكورس محتاج صلاحية على كل الأماكن')
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.badRequest('Choose the day and the time · اختار اليوم والساعة')
  let at: Date | null = null
  if (p.data.day) {
    at = cairoMoment(p.data.day, p.data.time || '00:00')
    if (!at) return errors.badRequest('Choose a real day and time · اختار يوم وساعة صح')
  }
  try { return successResponse(await setRelease(p.data.sessionId, at), 'Saved') } catch (e) { return recordedError(e) }
}
