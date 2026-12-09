/**
 * S639 «do it at home» for the family. GET ?studentId= → the activity of the last session of each of the child's groups.
 * POST { studentId, sessionId } → «we did it 👍». Parent / guardian with the LEARNING area open (X13); the student sees
 * his own (GET only).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { assertGuardianAccessToStudent } from '@/lib/academic/guardian'
import { prisma } from '@/lib/prisma'
import { childHomeActivities, HomeActivityError, markDone } from '@/lib/home-activity/engine'

export const dynamic = 'force-dynamic'

async function who(studentId: string | null) {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const role = session.user.role
  if (role === 'STUDENT') {
    const s = await prisma.student.findFirst({ where: { userId: session.user.id }, select: { id: true } })
    if (!s || (studentId && studentId !== s.id)) return { error: errors.forbidden() }
    return { userId: session.user.id, studentId: s.id, parent: false }
  }
  if (role !== 'PARENT' && role !== 'GUARDIAN') return { error: errors.forbidden() }
  if (!studentId || !(await assertGuardianAccessToStudent(session.user.id, studentId))) return { error: errors.forbidden() }
  const { parentMay } = await import('@/lib/family/access')
  if (!(await parentMay(session.user.id, studentId, 'LEARNING'))) return { error: errors.forbidden() }
  return { userId: session.user.id, studentId, parent: true }
}

export async function GET(request: NextRequest) {
  const w = await who(request.nextUrl.searchParams.get('studentId'))
  if ('error' in w) return w.error
  return successResponse(await childHomeActivities(w.studentId))
}

export async function POST(request: NextRequest) {
  const p = z.object({ studentId: z.string().min(5).max(40), sessionId: z.string().min(5).max(40) }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const w = await who(p.data.studentId)
  if ('error' in w) return w.error
  if (!w.parent) return errors.forbidden()
  try { return successResponse(await markDone(w.userId, w.studentId, p.data.sessionId)) } catch (e) {
    if (e instanceof HomeActivityError) return errorResponse(e.code, e.message, e.status)
    throw e
  }
}
