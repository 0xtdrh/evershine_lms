/**
 * S2774: which screens this person has already been shown (kept on the server, so a new phone does not start again).
 * GET → { on, state }; PUT { act: 'done' | 'later', page } | { act: 'off' | 'reset' }. Only the signed-in person's own.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { TOUR_KEY, TOUR_SETTINGS_KEY, applyTourAct, cleanTourAct, cleanTourSettings, cleanTourState, tourOnFor } from '@/lib/guide/screen-tour'

export const dynamic = 'force-dynamic'

export async function GET() {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  const [state, settings] = await Promise.all([getSetting<unknown>(TOUR_KEY(s.user.id), null), getSetting<unknown>(TOUR_SETTINGS_KEY, null)])
  return successResponse({ on: tourOnFor(cleanTourSettings(settings), String(s.user.role)), today: cairoToday(), state: cleanTourState(state) })
}

export async function PUT(req: NextRequest) {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  const act = cleanTourAct(await req.json().catch(() => null))
  if (!act) return errors.badRequest('Unknown page or action')
  try {
    const key = TOUR_KEY(s.user.id)
    const state = applyTourAct(cleanTourState(await getSetting<unknown>(key, null)), act, cairoToday())
    await setSetting(key, state, s.user.id)
    return successResponse({ state })
  } catch (e) {
    console.error('[ME-TOURS]', e)
    return errors.internal()
  }
}
