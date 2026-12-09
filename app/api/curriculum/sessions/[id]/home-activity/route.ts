/** PUT /api/curriculum/sessions/[id]/home-activity { activity: { textAr, textEn?, askAr?, askEn? } | null } — S639: curriculum editors write «do it at home». */
import { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { curriculumViewer, readJson } from '@/lib/curriculum/api'
import { homeActivitySchema } from '@/lib/home-activity/rules'
import { HomeActivityError, setHomeActivity } from '@/lib/home-activity/engine'

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const { v, err } = await curriculumViewer()
  if (err) return err
  const { body, err: bad } = await readJson(request)
  if (bad) return bad
  const raw = (body as { activity?: unknown } | null)?.activity ?? null
  let activity = null
  if (raw !== null) {
    const p = homeActivitySchema.safeParse(raw)
    if (!p.success) return errors.validation(p.error)
    activity = p.data
  }
  try { return successResponse(await setHomeActivity(v!, id, activity), 'Saved') } catch (e) {
    if (e instanceof HomeActivityError) return errorResponse(e.code, e.message, e.status)
    throw e
  }
}
