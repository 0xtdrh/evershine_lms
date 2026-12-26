/**
 * PUT /api/curriculum/sessions/[id]/marks — S2478 (owner 24/12): the session's marks, body { marks: [{ key, ar, en, noteAr?, noteEn?, skillId? }] }
 * (≤ 3; [] clears). A setting, so it also works on a published version (curriculum editors / approvers).
 */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { setSessionMarks } from '@/lib/curriculum/engine'
import { curriculumViewer, outcomeError, readJson } from '@/lib/curriculum/api'

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const { v, err } = await curriculumViewer()
  if (err) return err
  const { body, err: bad } = await readJson(request)
  if (bad) return bad
  const o = await setSessionMarks(v!, id, (body as { marks?: unknown } | null)?.marks ?? null)
  if (!o.ok) return outcomeError(o)
  return successResponse(null, 'Saved')
}
