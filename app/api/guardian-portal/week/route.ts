/** GET /api/guardian-portal/week?w=YYYY-MM-DD (a Friday; default the last one) — S637 «your child's week» for the family. */
import { isRealDay } from '@/lib/validation/day'
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { cairoToday } from '@/lib/dates/cairo'
import { lastFriday, weekOf } from '@/lib/portal/week-calc'
import { familyWeek, gatheredOf } from '@/lib/portal/week'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return errors.forbidden()
  const today = cairoToday()
  const w = request.nextUrl.searchParams.get('w')
  // any Friday from the last 12 weeks; otherwise the last one
  const ok = w && isRealDay(w) && new Date(`${w}T00:00:00Z`).getUTCDay() === 5 && w <= today && w >= new Date(Date.now() - 84 * 86_400_000).toISOString().slice(0, 10)
  const friday = ok ? w! : lastFriday(today)
  return successResponse({ friday, ...weekOf(friday), children: await familyWeek(session.user.id, friday), more: await gatheredOf(session.user.id, friday) })
}
