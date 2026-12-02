/**
 * S144: challenges.
 * GET  — the challenges this person sees (students: their communities; staff: all) + stamps / discounts to pick from (staff)
 * POST { id?, titleAr, titleEn?, bodyAr?, bodyEn?, scope, startsAt, endsAt, stampId?, discountTypeId? } — create / change (community:create)
 * POST { winners: { challengeId, picks: [{ postId, place }] } } — pick the winners (instructor among his students; managers any)
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { challenges, pickWinners, saveChallenge } from '@/lib/community/engine'
import { fail, signedIn } from '@/lib/community/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const list = await challenges(user!)
    const staff = checkPermission(user!.role as never, 'community', 'create')
    const [stamps, discounts] = staff ? await Promise.all([
      prisma.passportStamp.findMany({ where: { active: true }, select: { id: true, nameEn: true, nameAr: true, icon: true }, orderBy: { nameEn: 'asc' } }),
      prisma.discountType.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
    ]) : [[], []]
    return successResponse({ challenges: list, stamps, discounts })
  } catch (e) { return fail(e) }
}

const save = z.object({
  id: z.string().max(40).nullable().optional(),
  titleAr: z.string().trim().min(3).max(120), titleEn: z.string().trim().max(120).optional(),
  bodyAr: z.string().max(3000).nullable().optional(), bodyEn: z.string().max(3000).nullable().optional(),
  scope: z.string().max(60), startsAt: z.string().min(8), endsAt: z.string().min(8),
  stampId: z.string().max(40).nullable().optional(), discountTypeId: z.string().max(40).nullable().optional(),
})
const winners = z.object({ winners: z.object({ challengeId: z.string().max(40), picks: z.array(z.object({ postId: z.string().max(40), place: z.number().int().min(1).max(10) })).min(1).max(10) }) })

export async function POST(request: NextRequest) {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const body = await request.json()
    if (body && typeof body === 'object' && 'winners' in body) {
      if (!checkPermission(user!.role as never, 'community', 'update')) return errors.forbidden()
      const w = winners.parse(body).winners
      return successResponse(await pickWinners(user!, w.challengeId!, w.picks as { postId: string; place: number }[]), 'Winners picked · الفايزين اتختاروا')
    }
    if (!checkPermission(user!.role as never, 'community', 'create')) return errors.forbidden()
    const v = save.parse(body)
    return successResponse(await saveChallenge(user!, v.id ?? null, v as never), 'Saved · اتحفظ')
  } catch (e) { return fail(e) }
}
