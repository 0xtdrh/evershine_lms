/**
 * GET /api/guide/videos — the ▶ videos of the guide steps (anyone signed in).
 * PUT { key, url | null } — set / remove one (platform_settings:update). Fix batch 22/12, S476.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { GUIDE_VIDEOS_KEY, cleanVideoUrl, type GuideVideos } from '@/lib/guide/videos'

export const dynamic = 'force-dynamic'

export async function GET() {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  return successResponse(await getSetting<GuideVideos>(GUIDE_VIDEOS_KEY, {}))
}

export async function PUT(req: NextRequest) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'platform_settings', 'update')) return errors.forbidden()
  const v = z.object({ key: z.string().min(3).max(160), url: z.string().max(400).nullable() }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const url = v.data.url ? cleanVideoUrl(v.data.url) : null
  if (v.data.url && !url) return errors.badRequest('Use an https link (YouTube, Drive, Cloudinary …) · حط لينك https (يوتيوب، درايف، Cloudinary …)')
  const all = { ...(await getSetting<GuideVideos>(GUIDE_VIDEOS_KEY, {})) }
  if (url) all[v.data.key] = url
  else delete all[v.data.key]
  await setSetting(GUIDE_VIDEOS_KEY, all, s.user.id)
  return successResponse(all)
}
