/** POST /api/cards/portal/lost { studentId } — 9/12 S632: the family reports the card lost → new QR at once, the old one stops; the branch prints a new one. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { familyCardUser } from '@/lib/cards/family-http'
import { PhotoError, reportLost } from '@/lib/cards/phone'
import { errorResponse } from '@/lib/api-response'

export async function POST(request: NextRequest) {
  const p = z.object({ studentId: z.string().min(5).max(40) }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const f = await familyCardUser(p.data.studentId)
  if ('error' in f) return f.error
  const rl = await rateLimit(`card-lost:${f.userId}`, 3, 24 * HOUR)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  try { return successResponse(await reportLost(f.userId, f.studentId), 'The old card stopped · الكارنيه القديم وقف') } catch (e) {
    if (e instanceof PhotoError) return errorResponse(e.code, e.message, 409)
    throw e
  }
}
