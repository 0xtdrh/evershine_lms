/** POST { groupId } — the family picks the group to come back to. PATCH { groupId? } — staff confirm the return. */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { askReturn, confirmReturn } from '@/lib/student-requests/engine'

const schema = z.object({ groupId: z.string().min(1).optional().nullable() })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success || !p.data.groupId) return errors.badRequest('Choose the group · اختار الجروب')
  const r = await askReturn(session.user, (await params).id, p.data.groupId)
  if (!r.ok) return r.status === 404 ? errors.notFound('Request') : r.status === 400 ? errors.badRequest(r.message ?? '') : errors.conflict(r.message ?? '')
  return successResponse({ asked: true })
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = schema.safeParse(await req.json().catch(() => ({})))
  if (!p.success) return errors.validation(p.error)
  try {
    const r = await confirmReturn(session.user, (await params).id, { origin: req.nextUrl.origin, cookie: req.headers.get('cookie') ?? '' }, p.data.groupId)
    if (!r.ok) return r.status === 403 ? errors.forbidden(r.message ?? '') : r.status === 404 ? errors.notFound('Request') : errors.conflict(r.message ?? '')
    return successResponse(r.value)
  } catch (e) {
    console.error('[STUDENT_REQUEST_RETURN]', e)
    return errors.internal()
  }
}
