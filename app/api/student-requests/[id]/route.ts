/** PATCH — staff decide { action: CONFIRM | KEEP | REJECT, note?, targetGroupId? }. DELETE — the family cancels an open request. */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { cancelRequest, decideRequest } from '@/lib/student-requests/engine'

const schema = z.object({ action: z.enum(['CONFIRM', 'KEEP', 'REJECT']), note: z.string().max(500).optional().nullable(), targetGroupId: z.string().min(1).optional().nullable() })

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    const r = await decideRequest(session.user, (await params).id, p.data as never, { origin: req.nextUrl.origin, cookie: req.headers.get('cookie') ?? '' })
    if (!r.ok) return r.status === 403 ? errors.forbidden(r.message ?? '') : r.status === 404 ? errors.notFound('Request') : r.status === 400 ? errors.badRequest(r.message ?? '') : errors.conflict(r.message ?? '')
    return successResponse(r.value)
  } catch (e) {
    console.error('[STUDENT_REQUEST_DECIDE]', e)
    return errors.internal()
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const r = await cancelRequest(session.user, (await params).id)
  if (!r.ok) return r.status === 404 ? errors.notFound('Request') : errors.conflict(r.message ?? '')
  return successResponse({ cancelled: true })
}
