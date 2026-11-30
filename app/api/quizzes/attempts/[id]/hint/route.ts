/** S104 (owner 30/11): POST { questionId } — the hint of a question during the student's own try (it then counts half). */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { quizHint } from '@/lib/quizzes/engine'
import { portalLessonViewer } from '@/lib/lms/api'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const parsed = z.object({ questionId: z.string().min(1).max(60) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const { v, err } = await portalLessonViewer(null)
  if (err) return err
  if (v!.asParent) return errors.forbidden()
  const o = await quizHint(v!.studentId, id, parsed.data.questionId!)
  if (!o.ok) return o.code === 'NOT_FOUND' ? errors.notFound('Hint') : errorResponse(o.code!, o.message!, 409)
  return successResponse(o.value)
}
