/** One photo / video of a course page: PATCH — words, where it shows, consent, cover; DELETE (website:update). */
import { errors, successResponse } from '@/lib/api-response'
import { mediaPatchSchema } from '@/lib/site/course-page'
import { deleteMedia, patchMedia } from '@/lib/site/course-page-store'
import { pageError, pageUser } from '@/lib/site/course-page-http'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ kind: string; id: string; mediaId: string }> }

export async function PATCH(request: Request, { params }: P) {
  const u = await pageUser(params, 'update')
  if ('error' in u) return u.error
  const parsed = mediaPatchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { await patchMedia(u.ref, u.userId, (await params).mediaId, parsed.data) } catch (e) { return pageError(e) }
  return successResponse({ saved: true })
}

export async function DELETE(_r: Request, { params }: P) {
  const u = await pageUser(params, 'update')
  if ('error' in u) return u.error
  try { await deleteMedia(u.ref, (await params).mediaId) } catch (e) { return pageError(e) }
  return successResponse({ deleted: true })
}
