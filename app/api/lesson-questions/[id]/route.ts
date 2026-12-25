/** S2769: POST { answer?, close?, fixedFor?, fixedBody? } — the instructor answers · PATCH { helped } — the child says if it helped. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { answerQuestion, sayHelped, type AnswerInput } from '@/lib/ask/engine'
import { portalLessonViewer } from '@/lib/lms/api'

type Ctx = { params: Promise<{ id: string }> }
const body = z.object({ answer: z.string().max(2000).optional(), close: z.boolean().optional(), fixedFor: z.enum(['GROUP', 'ALL']).nullable().optional(), fixedBody: z.string().max(600).optional() })
export async function POST(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = body.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await answerQuestion({ id: session.user.id, role: session.user.role, campusId: session.user.campusId }, (await params).id, p.data as AnswerInput)
  return r.ok === false ? errorResponse(r.code, r.message, r.status) : successResponse(r.value)
}
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { v, err } = await portalLessonViewer(null)
  if (err) return err
  if (v!.asParent) return errors.forbidden()
  const p = z.object({ helped: z.boolean() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await sayHelped(v!.studentId, (await params).id, p.data.helped)
  return r.ok === false ? errorResponse(r.code, r.message, r.status) : successResponse(r.value)
}
