/**
 * The page of one course (owner 13/12). GET — what is published, the draft, photos / videos, older versions (website:read).
 * PUT { page } — saves a draft. POST { action: PUBLISH | HIDE | DISCARD | RESTORE, slug?, versionId? } (website:update).
 */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { pageSchema } from '@/lib/site/course-page'
import { discardDraft, getCoursePage, hidePage, publishPage, restoreVersion, saveDraft } from '@/lib/site/course-page-store'
import { pageError, pageUser, type PageParams } from '@/lib/site/course-page-http'

export const dynamic = 'force-dynamic'

const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('PUBLISH'), slug: z.string().max(60).optional() }), z.object({ action: z.literal('HIDE') }),
  z.object({ action: z.literal('DISCARD') }), z.object({ action: z.literal('RESTORE'), versionId: z.string().min(1).max(40) }),
])

export async function GET(_r: Request, { params }: PageParams) {
  const u = await pageUser(params, 'read')
  if ('error' in u) return u.error
  const page = await getCoursePage(u.ref)
  return page ? successResponse(page) : errors.notFound('Course')
}

export async function PUT(request: Request, { params }: PageParams) {
  const u = await pageUser(params, 'update')
  if ('error' in u) return u.error
  const body = (await request.json().catch(() => null)) as { page?: unknown } | null
  const parsed = pageSchema.safeParse(body?.page)
  if (!parsed.success) return errors.validation(parsed.error)
  try { await saveDraft(u.ref, u.userId, parsed.data) } catch (e) { return pageError(e) }
  return successResponse(await getCoursePage(u.ref))
}

export async function POST(request: Request, { params }: PageParams) {
  const u = await pageUser(params, 'update')
  if ('error' in u) return u.error
  const parsed = action.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const v = parsed.data
  try {
    if (v.action === 'PUBLISH') await publishPage(u.ref, u.userId, v.slug)
    else if (v.action === 'HIDE') await hidePage(u.ref, u.userId)
    else if (v.action === 'DISCARD') await discardDraft(u.ref)
    else await restoreVersion(u.ref, u.userId, v.versionId)
  } catch (e) { return pageError(e) }
  return successResponse(await getCoursePage(u.ref))
}
