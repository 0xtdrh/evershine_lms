/**
 * 10-ب: one student month by month. Staff (education_stats:read + the student in their places): score, tier, change.
 * Parent of the student: score + change only — never the word excellent / normal / needs support (owner 4/12).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { canSeeStudent } from '@/lib/places/server'
import { studentTrend } from '@/lib/education/engine'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  const { id } = await params
  const role = session!.user.role as string
  try {
    if (role === 'PARENT' || role === 'GUARDIAN') {
      const { assertGuardianAccessToStudent } = await import('@/lib/academic/guardian')
      if (!(await assertGuardianAccessToStudent(session!.user.id, id))) return errors.forbidden()
      // X13 (9/12): the score is made of attendance, homework and quizzes = learning
      const { parentMay } = await import('@/lib/family/access')
      if (!(await parentMay(session!.user.id, id, 'LEARNING'))) return errors.forbidden()
      return successResponse((await studentTrend(id)).map((m) => ({ ym: m.ym, score: m.score, change: m.change })))
    }
    if (!checkPermission(role as never, 'education_stats', 'read') || !(await canSeeStudent(session!.user, id))) return errors.forbidden()
    return successResponse(await studentTrend(id))
  } catch (e) { console.error('[EDU_TREND]', e); return errors.internal() }
}
