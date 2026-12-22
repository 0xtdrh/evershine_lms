/**
 * G2: one challenge. PATCH { status: 'CLOSED' } = stop it now (gamification:approve, or the one who made it).
 * POST { act: 'claim', studentId, note } = «we did it» (the child's parent or the child; FAMILY / TEACHER challenges);
 *      { act: 'decide', entryId, approve } = the instructor of the child's group / staff of its place (gamification:create).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { studentViewer } from '@/lib/students/access'
import { claim, decide } from '@/lib/nova/challenges'

type P = { params: Promise<{ id: string }> }

export async function PATCH(req: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  const { id } = await params
  const c = await prisma.novaChallenge.findUnique({ where: { id } })
  if (!c) return errors.notFound('Challenge')
  if (!checkPermission(session.user.role, 'gamification', 'approve') && c.createdById !== session.user.id) return errors.forbidden()
  const b = await req.json().catch(() => ({})) as { status?: string }
  if (b.status !== 'CLOSED') return errors.badRequest('Unknown status · حالة مش معروفة')
  return successResponse(await prisma.novaChallenge.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date() } }))
}

export async function POST(req: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  const { id } = await params
  const b = await req.json().catch(() => ({})) as { act?: string; studentId?: string; note?: string; entryId?: string; approve?: boolean }
  if (b.act === 'claim') {
    const sid = String(b.studentId ?? '')
    const v = sid ? await studentViewer(session.user as never, sid) : null
    if (v !== 'PARENT' && v !== 'STUDENT') return errors.forbidden()
    const r = await claim(id, sid, session.user.id, String(b.note ?? ''))
    if ('error' in r) return errorResponse(r.error, r.error === 'DONE' ? 'Already done 🎉 · خلص قبل كده 🎉' : 'This challenge is not open · التحدي ده مش مفتوح', 409)
    return successResponse(r)
  }
  if (b.act === 'decide') {
    if (!checkPermission(session.user.role, 'gamification', 'create')) return errors.forbidden()
    const e = await prisma.novaChallengeEntry.findUnique({ where: { id: String(b.entryId ?? '') } })
    if (!e || e.challengeId !== id) return errors.notFound('Claim')
    const v = await studentViewer(session.user as never, e.studentId)
    if (v !== 'TEACHER' && v !== 'STAFF') return errors.forbidden()
    const r = await decide(e.id, !!b.approve, session.user.id)
    return r ? successResponse(r) : errors.badRequest('Already decided · اتحسم قبل كده')
  }
  return errors.badRequest('Unknown action · طلب مش معروف')
}
