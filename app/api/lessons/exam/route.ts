/** S2771: POST { sessionId, groupId, action: START | END } — the child's own exam in a lecture. */
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { portalLessonViewer } from '@/lib/lms/api'
import { studentLessonAccess } from '@/lib/lms/engine'
import { endExam, startExam } from '@/lib/exam/engine'

const body = z.object({ sessionId: z.string().min(1).max(40), groupId: z.string().min(1).max(40), action: z.enum(['START', 'END']) })
export async function POST(request: Request) {
  const { v, err } = await portalLessonViewer(null)
  if (err) return err
  if (v!.asParent) return errors.forbidden('The student takes the exam himself · الطالب هو اللي بيدخل الامتحان')
  const p = body.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const a = await studentLessonAccess(v!.studentId, p.data.groupId, p.data.sessionId, 'OPEN')
  if (!a.ok) return errorResponse(a.code ?? 'FORBIDDEN', a.message ?? 'Not allowed', 403)
  const r = await (p.data.action === 'START' ? startExam : endExam)(v!.studentId, p.data.sessionId, p.data.groupId)
  return r.ok === false ? errorResponse(r.code, r.message, 409) : successResponse(r.value)
}
