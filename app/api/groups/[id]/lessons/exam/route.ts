/** S2771: the exam sheet of a lecture for the people who run the group. GET ?session=<id> · POST { sessionId, studentId, reason } = another try. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { canManageGroupLessons } from '@/lib/lms/engine'
import { examAgain, groupExam } from '@/lib/exam/engine'

type Ctx = { params: Promise<{ id: string }> }
async function guard(id: string) {
  const { session, error } = await requireSession()
  if (error || !session) return { err: error! }
  if (!(await canManageGroupLessons({ id: session.user.id, role: session.user.role, campusId: session.user.campusId }, id))) return { err: errors.forbidden() }
  return { userId: session.user.id }
}
export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const g = await guard(id)
  if (g.err) return g.err
  const d = await groupExam(id, request.nextUrl.searchParams.get('session') ?? '')
  return d ? successResponse(d) : errors.notFound('Exam')
}
const again = z.object({ sessionId: z.string().min(1).max(40), studentId: z.string().min(1).max(40), reason: z.string().trim().min(3).max(300) })
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const g = await guard(id)
  if (g.err) return g.err
  const p = again.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await examAgain(id, p.data.sessionId, p.data.studentId, p.data.reason, g.userId!)
  return r.ok === false ? errorResponse(r.code, r.message, 409) : successResponse(r.value)
}
