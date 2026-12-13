/** Photos and videos of a course page. POST — add one; PUT { order: ids } — the whole order (website:update). */
import { z } from 'zod'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { mediaSchema } from '@/lib/site/course-page'
import { addMedia, orderMedia } from '@/lib/site/course-page-store'
import { pageError, pageUser, type PageParams } from '@/lib/site/course-page-http'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, { params }: PageParams) {
  const u = await pageUser(params, 'update')
  if ('error' in u) return u.error
  const parsed = mediaSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { return createdResponse(await addMedia(u.ref, u.userId, parsed.data)) } catch (e) { return pageError(e) }
}

export async function PUT(request: Request, { params }: PageParams) {
  const u = await pageUser(params, 'update')
  if ('error' in u) return u.error
  const parsed = z.object({ order: z.array(z.string().min(1).max(40)).max(100) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  await orderMedia(u.ref, parsed.data.order)
  return successResponse({ saved: true })
}
