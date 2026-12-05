/**
 * S354: the signed-in person's own saved views of lists (lib/ui/saved-views.ts). GET → { views }; PUT { views } saves.
 * Only their own; nothing here is shared with anyone (sharing = sending the view's link).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cleanViews, viewsKey } from '@/lib/ui/saved-views'

export const dynamic = 'force-dynamic'

export async function GET() {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  return successResponse({ views: cleanViews(await getSetting<unknown>(viewsKey(s.user.id as string), [])) })
}

export async function PUT(req: NextRequest) {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  const body = await req.json().catch(() => null)
  if (!body || !Array.isArray(body.views)) return errors.badRequest('views is needed')
  const views = cleanViews(body.views)
  try {
    await setSetting(viewsKey(s.user.id as string), views, s.user.id as string)
    return successResponse({ views })
  } catch (e) {
    console.error('[SAVED-VIEWS]', e)
    return errors.internal()
  }
}
