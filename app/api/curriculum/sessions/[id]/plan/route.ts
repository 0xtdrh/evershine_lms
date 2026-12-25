/** 3-أ (S193 S212): the plan of a session. PUT { plan } saves (null clears) · { file } = the curriculum team's JSON file, read into a plan and given back (not saved). Draft only. */
import { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { curriculumViewer, readJson } from '@/lib/curriculum/api'
import { savePlan } from '@/lib/lesson-plan/engine'
import { planFromFile } from '@/lib/lesson-plan/rules'
import { liveFail } from '@/lib/live/http'

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { v, err } = await curriculumViewer()
  if (err) return err
  if (!v!.canEdit) return errors.forbidden()
  const { body, err: bad } = await readJson(request)
  if (bad) return bad
  const b = (body ?? {}) as { plan?: unknown; file?: unknown }
  if ('file' in b) { const r = planFromFile(b.file); return r ? successResponse(r) : errorResponse('INVALID', 'This is not a session file · ده مش ملف حصة', 400) }
  if (!('plan' in b)) return errors.badRequest('plan is required')
  try { return successResponse(await savePlan((await params).id, b.plan), 'Saved') } catch (e) { return liveFail(e) }
}
