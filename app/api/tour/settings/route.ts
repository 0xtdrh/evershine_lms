/** S2774: the first-visit tour for the team / for families. GET + PUT { staff, families } — platform_settings:update. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { checkPermission } from '@/lib/rbac'
import { TOUR_SETTINGS_KEY, cleanTourSettings } from '@/lib/guide/screen-tour'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'platform_settings', 'update')) return errors.forbidden()
  return successResponse(cleanTourSettings(await getSetting<unknown>(TOUR_SETTINGS_KEY, null)))
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'platform_settings', 'update')) return errors.forbidden()
  const b = await req.json().catch(() => null)
  if (typeof b?.staff !== 'boolean' || typeof b?.families !== 'boolean') return errors.badRequest('staff and families are needed')
  const v = { staff: b.staff, families: b.families }
  await setSetting(TOUR_SETTINGS_KEY, v, session.user.id as string)
  return successResponse(v)
}
