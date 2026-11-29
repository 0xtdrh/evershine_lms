/**
 * PUT /api/curriculum/sessions/[id]/display — S102 (owner 29/11): how this lesson is shown to students.
 * Body { display: { mode: SCROLL | STEPS | PAGES, stepGate?, pages?: { blockId: n } } | null } (null = by age).
 * A setting, so it also works on a published version (curriculum editors / approvers).
 */

import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { setSessionDisplay } from '@/lib/curriculum/engine'
import { curriculumViewer, outcomeError, readJson } from '@/lib/curriculum/api'
import { parseDisplay } from '@/lib/lms/display'

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const { v, err } = await curriculumViewer()
  if (err) return err
  const { body, err: bad } = await readJson(request)
  if (bad) return bad
  const display = parseDisplay((body as { display?: unknown } | null)?.display)
  const o = await setSessionDisplay(v!, id, display)
  if (!o.ok) return outcomeError(o)
  return successResponse({ display }, 'Saved')
}
