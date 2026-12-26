/** S2769: a child's questions under a lesson. GET ?session&g(&s = a parent's child, read only) · POST { sessionId, groupId, body }. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { askQuestion, lessonQuestionsFor } from '@/lib/ask/engine'
import { portalLessonViewer } from '@/lib/lms/api'
import { rateLimit } from '@/lib/rate-limit-db'

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const { v, err } = await portalLessonViewer(sp.get('s'))
  if (err) return err
  const r = await lessonQuestionsFor(v!.studentId, sp.get('g') ?? '', sp.get('session') ?? '', v!.asParent)
  return r.ok === false ? errorResponse(r.code, r.message, r.status) : successResponse(r.value)
}
export async function POST(request: NextRequest) {
  const { v, err } = await portalLessonViewer(null)
  if (err) return err
  if (v!.asParent) return errors.forbidden('The student asks from his own account · الطالب بيسأل من حسابه')
  const p = z.object({ sessionId: z.string().min(1).max(40), groupId: z.string().min(1).max(40), body: z.string().max(600) }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  if (!(await rateLimit(`ask:${v!.studentId}`, 10, 60_000)).ok) return errorResponse('TOO_MANY', 'Slow down a little · براحة شوية', 429)
  const r = await askQuestion(v!.studentId, p.data.groupId, p.data.sessionId, p.data.body)
  return r.ok === false ? errorResponse(r.code, r.message, r.status) : successResponse(r.value)
}
