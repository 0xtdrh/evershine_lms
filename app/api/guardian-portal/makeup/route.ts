/** a05: the family sees the sessions its child missed and books the makeup itself (when the setting allows). Same shape as /api/makeup. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { requireSession } from '@/lib/academic/api-helpers'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { prisma } from '@/lib/prisma'
import { bookMakeup, cancelMakeup, makeupOptions, missedSessions } from '@/lib/makeup/engine'
import { makeupSchema } from '@/lib/makeup/rules'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { isRealDay } from '@/lib/validation/day'

/** a parent: a child whose requests he may ask for */
async function mine(studentId: string) {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  if (session.user.role !== 'PARENT' && session.user.role !== 'GUARDIAN') return { error: errors.forbidden() }
  if (!(await getChildrenForGuardianUser(session.user.id, 'REQUESTS')).some((c) => c.id === studentId)) return { error: errors.forbidden() }
  return { userId: session.user.id }
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, student = sp.get('student') ?? '', from = sp.get('from'), date = sp.get('date') ?? ''
  const m = await mine(student)
  if (m.error) return m.error
  try {
    if (from && isRealDay(date)) {
      if (!(await missedSessions(student)).sessions.some((s) => s.groupId === from && s.date === date)) return errors.forbidden()
      return successResponse(await makeupOptions(student, from, date))
    }
    return successResponse(await missedSessions(student))
  } catch (e) { return failure(e) }
}

export async function POST(req: NextRequest) {
  const v = makeupSchema.omit({ note: true }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const m = await mine(v.data.studentId)
  if (m.error) return m.error
  const limited = await rateLimit(`makeup:${m.userId}`, 20, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return successResponse(await bookMakeup(v.data, { id: m.userId, source: 'FAMILY' })) } catch (e) { return failure(e) }
}

export async function DELETE(req: NextRequest) {
  const b = await prisma.makeupBooking.findUnique({ where: { id: req.nextUrl.searchParams.get('id') ?? '-' }, select: { id: true, studentId: true } })
  if (!b) return errors.notFound('Makeup')
  const m = await mine(b.studentId)
  if (m.error) return m.error
  try { await cancelMakeup(b.id, { family: true }); return successResponse({ ok: true }) } catch (e) { return failure(e) }
}
