/** N1: the games library. GET nova_daily:read (?status=) · POST = a new DRAFT (nova_daily:create). */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { checkGame } from '@/lib/daily/engine'
import { gameBody } from '@/lib/daily/schema'


export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'read')) return errors.forbidden()
  const status = req.nextUrl.searchParams.get('status')
  const games = await prisma.dailyGame.findMany({ where: status ? { status } : {}, orderBy: { updatedAt: 'desc' }, take: 300 })
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  const stats = await prisma.dailyPlay.groupBy({ by: ['gameId'], where: { day: { gte: since } }, _count: { _all: true }, _sum: { score: true, max: true } })
  return successResponse({ games: games.map((g) => { const st = stats.find((x) => x.gameId === g.id); return { ...g, plays30: st?._count._all ?? 0, pct30: st?._sum.max ? Math.round(((st._sum.score ?? 0) / st._sum.max) * 100) : null } }) })
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'create')) return errors.forbidden()
  const p = gameBody.safeParse(await req.json().catch(() => ({})))
  if (!p.success) return errors.validation(p.error)
  const d = p.data as { template: string; titleAr: string; titleEn: string; data: unknown; skill: string; ageMin: number; ageMax: number; difficulty: number }
  const problems = checkGame(d)
  if (problems.length) return errors.badRequest(problems[0])
  return createdResponse(await prisma.dailyGame.create({ data: { ...d, data: d.data as object, status: 'DRAFT', createdById: session.user.id } }))
}
