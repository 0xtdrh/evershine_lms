/**
 * S795 + S796: the QR in a partner's hall.
 * POST { code }                — the signed-in instructor arrived (place + time for the session nearest to now).
 * POST { code, topic, text }   — «there is a problem in the place» from the same page (told to the place's coordinator and to us).
 * The code is the only thing the browser sends: the place comes from it, the person from the session.
 */
import type { NextRequest } from 'next/server'
import { errors } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { outcome } from '@/lib/partners/http'
import { scanArrival, staffIssue } from '@/lib/partner-portal/ops'

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const limited = await rateLimit(`arrive:${session.user.id}`, 20, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const scan = await scanArrival(session.user.id, b.code)
  if (!scan.ok || b.topic === undefined) return outcome(scan, 'Arrival recorded · الوصول اتسجّل')
  return outcome(await staffIssue(session.user.id, scan.value.campusId, b.topic, b.text), 'Sent to the place · اتبعت للمكان')
}
