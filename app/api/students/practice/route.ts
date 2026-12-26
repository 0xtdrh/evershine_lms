/** 3-أ (S208): the approved practical work of a child (profile → my works). ?studentId= · staff of his place / his instructor / his family / himself. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { practiceOf } from '@/lib/lesson-plan/teams'
import { studentViewer } from '@/lib/students/access'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const id = request.nextUrl.searchParams.get('studentId') ?? ''
  const v = id ? await studentViewer({ id: session.user.id, role: String(session.user.role), campusId: session.user.campusId }, id) : null
  if (!v) return errors.forbidden()
  return successResponse(await practiceOf(id, v === 'PARENT'))
}
