/** GET / PATCH / DELETE /api/job-titles/[id] — one job title (Super Admin only). DELETE closes it when people had it. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { removeTitle, titleDetail, updateTitle } from '@/lib/job-titles/engine'
import { titleSchema } from '@/lib/job-titles/rules'
import { superAdmin, titleFail } from '@/lib/job-titles/http'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: P) {
  const w = await superAdmin()
  if (w.err) return w.err
  const d = await titleDetail((await params).id)
  return d ? successResponse(d) : errors.notFound('Job title')
}

export async function PATCH(req: NextRequest, { params }: P) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = titleSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    return successResponse(await updateTitle((await params).id, p.data as never))
  } catch (e) {
    return titleFail(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const w = await superAdmin()
  if (w.err) return w.err
  try {
    return successResponse(await removeTitle((await params).id))
  } catch (e) {
    return titleFail(e)
  }
}
