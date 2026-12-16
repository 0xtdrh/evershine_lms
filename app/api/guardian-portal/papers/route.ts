/** NG25: the papers the office shows to this parent, for every child (open each one via /api/students/<id>/papers/<paperId>). */
import { successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { familyPapers } from '@/lib/student-papers/engine'
import { paperFail } from '@/lib/student-papers/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    return successResponse(await familyPapers(session.user))
  } catch (e) {
    return paperFail(e)
  }
}
