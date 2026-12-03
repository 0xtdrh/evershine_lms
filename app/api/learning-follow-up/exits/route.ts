/**
 * Item 10 S81: where students stop. GET (no levelId) = the levels to pick; GET ?levelId&campusId&days&session = lessons funnel
 * (+ the parts of one lesson). The owner / admins / branch managers (learning_followup:approve) and the curriculum team.
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { exitLevels, exitPoints } from '@/lib/followup/exits-engine'
import { followUpUser } from '@/lib/followup/http'
import { loadPlaces, onePlace } from '@/lib/places/server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await followUpUser('exits')
  if (error) return error
  try {
    const sp = request.nextUrl.searchParams
    const levelId = sp.get('levelId')
    if (!levelId) return successResponse({ levels: await exitLevels(user!) })
    const p = await loadPlaces(user!)
    const campusId = sp.get('campusId') ? onePlace(p, sp.get('campusId')) : null
    if (sp.get('campusId') && !campusId) return errors.forbidden()
    return successResponse(await exitPoints(user!, { levelId, campusId, days: Number(sp.get('days')) || 90, session: sp.get('session') ? Number(sp.get('session')) : null }, p))
  } catch (e) { console.error('[EXITS]', e); return errors.internal() }
}
