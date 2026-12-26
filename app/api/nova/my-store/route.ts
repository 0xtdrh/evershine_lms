/**
 * G3: the child's store, avatar, goal and season pass. GET ?studentId= (or the signed-in student) — any viewer of the child.
 * POST { act: 'take', itemId, studentId? } | { act: 'profile', avatarId?, goal?, studentId? } — the child itself or its parent only.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { studentViewer } from '@/lib/students/access'
import { rateLimit, HOUR } from '@/lib/rate-limit-db'
import { childSeason, childStore, saveProfile, StoreError, take } from '@/lib/nova/store'

async function who(user: { id: string; role: string }, asked: string | null) {
  let id = asked ?? ''
  if (!id && user.role === 'STUDENT') id = (await prisma.student.findFirst({ where: { userId: user.id }, select: { id: true } }))?.id ?? ''
  if (!id) return null
  const v = await studentViewer(user as never, id)
  return v ? { id, v } : null
}

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const w = await who(session.user, req.nextUrl.searchParams.get('studentId'))
  if (!w) return errors.forbidden()
  const store = await childStore(w.id)
  if (!store) return successResponse(null)
  return successResponse({ ...store, season: await childSeason(w.id), viewer: w.v, studentId: w.id })
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const b = await req.json().catch(() => ({})) as { act?: string; itemId?: string; studentId?: string; avatarId?: string | null; goal?: string | null }
  const w = await who(session.user, b.studentId ?? null)
  if (!w || (w.v !== 'STUDENT' && w.v !== 'PARENT')) return errors.forbidden()
  if (!(await rateLimit(`nova-store:${session.user.id}`, 60, HOUR)).ok) return errorResponse('RATE_LIMITED', 'Too many tries · محاولات كتير', 429)
  try {
    if (b.act === 'take') return successResponse(await take(w.id, String(b.itemId ?? ''), session.user.id))
    if (b.act === 'profile') return successResponse(await saveProfile(w.id, { avatarId: b.avatarId, goal: b.goal }))
    return errors.badRequest('act')
  } catch (e) {
    if (e instanceof StoreError) return errorResponse(e.code, e.message, e.status)
    return errors.internal()
  }
}
