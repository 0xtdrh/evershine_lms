/** S2772: POST { action: ASK | SHOW | HIDE, text? } — good words on the course page (ratings:update + the family's yes). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { decideRating } from '@/lib/course-rating/engine'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'ratings', 'update')
  if (denied) return denied
  const p = z.object({ action: z.enum(['ASK', 'SHOW', 'HIDE']), text: z.string().max(400).optional() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await decideRating({ id: session.user.id, role: session.user.role, campusId: session.user.campusId }, (await params).id, p.data.action, p.data.text)
  return r.ok === false ? errorResponse(r.code, r.message, r.status) : successResponse(r.value)
}
