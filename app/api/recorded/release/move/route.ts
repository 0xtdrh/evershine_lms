/**
 * S904 (owner 12/12): POST { levelId, notify } — move every subscriber of a recorded course to the newest curriculum version
 * (finished parts move with them; «what's new» is written for 14 days; the families are told when notify). recorded_courses:update
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { recordedError, recordedUser } from '@/lib/recorded/http'
import { loadPlaces } from '@/lib/places/server'
import { moveAll } from '@/lib/recorded/release-engine'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const u = await recordedUser('update')
  if ('error' in u) return u.error
  // like the catalogue: a course is company-wide, so changing it needs every place (the front desk renews, it does not edit)
  if (!(await loadPlaces(u.user as never)).all) return errors.forbidden('The course needs every place · الكورس محتاج صلاحية على كل الأماكن')
  const p = z.object({ levelId: z.string().min(1).max(40), notify: z.boolean().optional() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.badRequest('Choose the course · اختار الكورس')
  try { return successResponse(await moveAll(p.data.levelId, { notify: p.data.notify !== false })) } catch (e) { return recordedError(e) }
}
