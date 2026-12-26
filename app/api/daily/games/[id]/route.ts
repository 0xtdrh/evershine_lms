/**
 * N1: one game. PATCH { ...fields } edits a DRAFT (nova_daily:create); PATCH { status } moves it: REVIEW (create),
 * PUBLISHED / ARCHIVED / DRAFT (approve; publishing re-checks the game). POST = copy as a new DRAFT (create).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { checkGame, dailySettings } from '@/lib/daily/engine'
import { trialLeft } from '@/lib/daily/review-rules'
import { trialCounts } from '@/lib/daily/trial'
import { canSeeGroup } from '@/lib/places/server'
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
  // S1924: the numbers were looked at and the game stays as it is → counted again from now
  if (b.reviewed === true) {
    if (!can('approve')) return errors.forbidden()
    return successResponse(await prisma.dailyGame.update({ where: { id }, data: { reviewedAt: new Date() } }))
  }
  if (typeof b.status === 'string') {
    const to = b.status
    if (!['REVIEW', 'TRIAL', 'PUBLISHED', 'ARCHIVED', 'DRAFT'].includes(to)) return errors.badRequest('Unknown status · حالة مش معروفة')
    if (!(to === 'REVIEW' ? can('create') : can('approve'))) return errors.forbidden()
    // S1921: tried by the children of one of his own groups first
    let trialGroupId = g.trialGroupId
    if (to === 'TRIAL') {
      if (g.status !== 'REVIEW') return errors.badRequest('Send it for review first · ابعتها للمراجعة الأول')
      trialGroupId = typeof b.groupId === 'string' ? b.groupId : ''
      if (!trialGroupId || !(await canSeeGroup(session.user as never, trialGroupId))) return errors.badRequest('Choose the group that tries it · اختار الجروب اللي هيجرّبها')
      const pr = checkGame({ ...g, data: g.data }); if (pr.length) return errors.badRequest(pr[0])
    }
    if (to === 'PUBLISHED' && g.status !== 'PUBLISHED') {
      const left = trialLeft((await dailySettings()).trial, (await trialCounts([id])).get(id) ?? 0)
      if (left) return errors.badRequest(`${left} more children must try it first · لازم ${left} أطفال كمان يجرّبوها الأول`)
    }
    if (to === 'PUBLISHED') { const pr = checkGame({ ...g, data: g.data }); if (pr.length) return errors.badRequest(pr[0]) }
    return successResponse(await prisma.dailyGame.update({ where: { id }, data: { status: to, trialGroupId, reviewNote: typeof b.reviewNote === 'string' ? b.reviewNote.slice(0, 500) : g.reviewNote, ...(to === 'PUBLISHED' ? { publishedAt: new Date() } : {}) } }))
  }
  if (!can('create')) return errors.forbidden()
  if (g.status !== 'DRAFT') return errors.badRequest('Only a draft can be changed — copy it · المسودة بس اللي تتعدّل — اعمل نسخة')
  const p = gameBody.partial().safeParse(b)
  if (!p.success) return errors.validation(p.error)
  const next = { ...g, ...p.data, titleEn: p.data.titleEn ?? g.titleEn, data: p.data.data ?? g.data }
  const problems = checkGame(next as never)
  if (problems.length) return errors.badRequest(problems[0])
  return successResponse(await prisma.dailyGame.update({ where: { id }, data: { template: next.template, titleAr: next.titleAr, titleEn: next.titleEn, data: next.data as object, skill: next.skill, ageMin: next.ageMin, ageMax: next.ageMax, difficulty: next.difficulty, imageId: next.imageId ?? null, voiceId: next.voiceId ?? null } }))
}

export async function POST(_req: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'create')) return errors.forbidden()
  const { id } = await params
  const g = await prisma.dailyGame.findUnique({ where: { id } })
  if (!g) return errors.notFound('Game')
  return createdResponse(await prisma.dailyGame.create({ data: { template: g.template, titleAr: `${g.titleAr} (نسخة)`.slice(0, 120), titleEn: g.titleEn, data: g.data as object, skill: g.skill, ageMin: g.ageMin, ageMax: g.ageMax, difficulty: g.difficulty, imageId: g.imageId, voiceId: g.voiceId, status: 'DRAFT', copiedFromId: g.id, createdById: session.user.id } }))
}
