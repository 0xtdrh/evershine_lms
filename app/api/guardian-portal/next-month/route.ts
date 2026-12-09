/**
 * GET /api/guardian-portal/next-month — S640 (owner 9/12): the estimate of next month's invoice for each child whose
 * «continuing?» question is open. Parent / guardian: children with the MONEY area open (X13). Student (owner 9/12:
 * the student sees it too): own, with the same rule as his invoices (`studentMoneyView`).
 */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { studentMoneyView } from '@/lib/family/student-money'
import { nextMonthFor } from '@/lib/portal/next-month'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role
  let ids: string[] = []
  if (role === 'PARENT' || role === 'GUARDIAN') ids = (await getChildrenForGuardianUser(session.user.id, 'MONEY')).map((c) => c.id)
  else if (role === 'STUDENT') {
    const v = await studentMoneyView(session.user.id)
    if (v?.invoices) ids = [v.studentId]
  } else return errors.forbidden()
  return successResponse(await nextMonthFor(ids))
}
