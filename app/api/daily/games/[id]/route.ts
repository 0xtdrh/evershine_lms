/**
 * N1: one game. PATCH { ...fields } edits a DRAFT (nova_daily:create); PATCH { status } moves it: REVIEW (create),
 * PUBLISHED / ARCHIVED / DRAFT (approve; publishing re-checks the game). POST = copy as a new DRAFT (create).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { checkGame } from '@/lib/daily/engine'
import { gameBody } from '@/lib/daily/schema'

type P = { params: Promise<{ id: string }> }

export async function PATCH(req: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  const { id } = await params
  const g = await prisma.dailyGame.findUnique({ where: { id } })
  if (!g) return errors.notFound('Game')
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const can = (a: 'create' | 'approve') => checkPermission(session.user.role, 'nova_daily', a)
  if (typeof b.status === 'string') {
    const to = b.status
    if (!['REVIEW', 'PUBLISHED', 'ARCHIVED', 'DRAFT'].includes(to)) return errors.badRequest('Unknown status · حالة مش معروفة')
    if (!(to === 'REVIEW' ? can('create') : can('approve'))) return errors.forbidden()
    if (to === 'PUBLISHED') { const pr = checkGame({ ...g, data: g.data }); if (pr.length) return errors.badRequest(pr[0]) }
    return successResponse(await prisma.dailyGame.update({ where: { id }, data: { status: to, reviewNote: typeof b.reviewNote === 'string' ? b.reviewNote.slice(0, 500) : g.reviewNote, ...(to === 'PUBLISHED' ? { publishedAt: new Date() } : {}) } }))
  }
  if (!can('create')) return errors.forbidden()
  if (g.status !== 'DRAFT') return errors.badRequest('Only a draft can be changed — copy it · المسودة بس اللي تتعدّل — اعمل نسخة')
  const p = gameBody.partial().safeParse(b)
  if (!p.success) return errors.validation(p.error)
  const next = { ...g, ...p.data, titleEn: p.data.titleEn ?? g.titleEn, data: p.data.data ?? g.data }
  const problems = checkGame(next as never)
  if (problems.length) return errors.badRequest(problems[0])
  return successResponse(await prisma.dailyGame.update({ where: { id }, data: { template: next.template, titleAr: next.titleAr, titleEn: next.titleEn, data: next.data as object, skill: next.skill, ageMin: next.ageMin, ageMax: next.ageMax, difficulty: next.difficulty } }))
}

export async function POST(_req: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'create')) return errors.forbidden()
  const { id } = await params
  const g = await prisma.dailyGame.findUnique({ where: { id } })
  if (!g) return errors.notFound('Game')
  return createdResponse(await prisma.dailyGame.create({ data: { template: g.template, titleAr: `${g.titleAr} (نسخة)`.slice(0, 120), titleEn: g.titleEn, data: g.data as object, skill: g.skill, ageMin: g.ageMin, ageMax: g.ageMax, difficulty: g.difficulty, status: 'DRAFT', copiedFromId: g.id, createdById: session.user.id } }))
}
