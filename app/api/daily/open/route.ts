/** S1924: a child opened a game of today's list ({ gameId, studentId? }) — «opened and left» is counted from it. Same people as playing it. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { childOf } from '@/lib/daily/child'
import { opened } from '@/lib/daily/engine'

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const b = await req.json().catch(() => ({})) as { gameId?: unknown; studentId?: unknown }
  const me = await childOf(session.user as never, b.studentId)
  if (!me || typeof b.gameId !== 'string') return errors.forbidden()
  if (!(await rateLimit(`daily-open:${me}`, 60, HOUR)).ok) return successResponse({ ok: false })
  return successResponse({ ok: await opened(me, b.gameId) })
}
