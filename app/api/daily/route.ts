/**
 * N1 Nova Daily. GET = the signed-in student's day (game of the day + extras, rounds without the key, streak, skills);
 * GET ?studentId= = a child's summary (parents of the child, its instructors, staff of its place).
 * POST { gameId, answer, ms } = the student plays (graded on the server; once per game a day; 60 an hour).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { studentViewer } from '@/lib/students/access'
import { rateLimit, HOUR } from '@/lib/rate-limit-db'
import { childOf } from '@/lib/daily/child'
import { childSummary, myDay, play } from '@/lib/daily/engine'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const sid = req.nextUrl.searchParams.get('studentId')
  if (sid) {
    const v = await studentViewer(session.user as never, sid)
    if (!v) return errors.forbidden()
    // N3: a parent opens the child's day to play with a young child (?day=1)
    if (req.nextUrl.searchParams.get('day') === '1') return v === 'PARENT' ? successResponse(await myDay(sid)) : errors.forbidden()
    return successResponse(await childSummary(sid))
  }
  if (session.user.role !== 'STUDENT') return errors.forbidden()
  const me = await childOf(session.user as never, null)
  return me ? successResponse(await myDay(me)) : errors.forbidden()
}

const body = z.object({ gameId: z.string().min(1).max(191), answer: z.unknown(), ms: z.number().min(0).max(3_600_000), studentId: z.string().max(191).optional() })
const MSG: Record<string, [string, number]> = {
  MODULE_OFF: ['Nova Daily is switched off · Nova Daily مقفول', 409], NOT_ALLOWED: ['Not open for this child yet · لسه مش متاح للطفل ده', 403],
  NOT_TODAY: ['This game is not in today\'s list · اللعبة دي مش من ألعاب النهارده', 409], PLAYED: ['Already played today — come back tomorrow · اتلعبت النهارده — تعالى بكرة', 409],
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const raw = await req.json().catch(() => ({})) as Record<string, unknown>
  const me = await childOf(session.user as never, raw.studentId)
  if (!me) return errors.forbidden()
  if (!(await rateLimit(`daily:${me}`, 60, HOUR)).ok) return errorResponse('RATE_LIMITED', 'Too many tries — rest a little · محاولات كتير — استريح شوية', 429)
  const p = body.safeParse(raw)
  if (!p.success) return errors.validation(p.error)
  const r = await play(me, p.data.gameId, p.data.answer, p.data.ms)
  if ('error' in r) { const [m, s] = MSG[r.error]; return errorResponse(r.error, m, s) }
  return successResponse(r)
}
