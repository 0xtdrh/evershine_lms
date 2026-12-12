/** GET ?s=<studentId> — the family's view: the student's groups, past requests, and (if frozen / stopped) where to come back. */

import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { familyRequests } from '@/lib/student-requests/engine'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const s = req.nextUrl.searchParams.get('s')
  if (!s) return errors.badRequest('s is required')
  const v = await familyRequests(session.user, s)
  if (!v) return errors.forbidden('Freezing, stopping or changing a group is asked by your parent (or by an adult student). Tell your parent what you want · التجميد أو الإيقاف أو تغيير الجروب بيطلبه ولي الأمر (أو الطالب الكبير). قول لولي أمرك عايز إيه')
  return successResponse(v)
}
