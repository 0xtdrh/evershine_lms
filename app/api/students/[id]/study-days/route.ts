/** S2795: GET — the study-days board of one child (himself, his parent, his instructor, staff of his place). */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { studentViewer } from '@/lib/students/access'
import { childStudyBoard } from '@/lib/study/engine'

export const dynamic = 'force-dynamic'
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id } = await params
  if (!(await studentViewer({ id: session.user.id, role: session.user.role, campusId: session.user.campusId }, id))) return errors.forbidden()
  return successResponse(await childStudyBoard(id))
}
