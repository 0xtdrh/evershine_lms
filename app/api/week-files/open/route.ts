/** 2-د (S2783): the teacher scans the code on the printed file (or types the emergency number) → that session's guide. 20 tries / 10 minutes. */
import type { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { GuideError, openWeekFile } from '@/lib/guide-access/engine'
import { openSchema } from '@/lib/guide-access/rules'

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = openSchema.safeParse(await req.json().catch(() => null)); if (!p.success) return errors.validation(p.error)
  if (!(await rateLimit(`weekfile:${session.user.id}`, 20, 10 * MINUTE)).ok) return errorResponse('TOO_MANY', 'Too many tries. Wait ten minutes · محاولات كتير. استنى 10 دقايق', 429)
  try { return successResponse(await openWeekFile({ id: session.user.id, role: session.user.role }, p.data.code)) }
  catch (e) { if (e instanceof GuideError) return errorResponse(e.code, e.message, e.status); console.error('[week-files/open]', e); return errors.internal() }
}
