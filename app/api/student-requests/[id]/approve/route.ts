/** POST { approve: boolean, note? } — a manager (student_requests:approve) approves money / an exception. */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { approveRequest } from '@/lib/student-requests/engine'

const schema = z.object({ approve: z.boolean(), note: z.string().max(500).optional().nullable() })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    const r = await approveRequest(session.user, (await params).id, p.data as never, { origin: req.nextUrl.origin, cookie: req.headers.get('cookie') ?? '' })
    if (!r.ok) return r.status === 403 ? errors.forbidden(r.message ?? '') : r.status === 404 ? errors.notFound('Request') : errors.conflict(r.message ?? '')
    return successResponse(r.value)
  } catch (e) {
    console.error('[STUDENT_REQUEST_APPROVE]', e)
    return errors.internal()
  }
}
