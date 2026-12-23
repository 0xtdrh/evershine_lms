/**
 * G1 «نوفا» settings (S2025–S2030): GET = layers + change log + badges + the company layer resolved (gamification:read);
 * PUT { scope, scopeId, data, fromDate?, toDate? } = save a layer (gamification:approve; a branch manager only his places);
 * POST { act: 'preview', data, studentId? } = the card with these settings without saving (S2027);
 *      { act: 'restore', logId } / { act: 'void', pointId } / { act: 'seed' } (gamification:approve).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { canSeeGroup, canSeeStudent, requestPlaces, studentWhere } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { novaOn, restoreLog, saveLayer, seedBadges, settingsFor, voidPoint, SCOPES } from '@/lib/nova/engine'
import { layer, rankOf } from '@/lib/nova/rules'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'read')) return errors.forbidden()
  // the ready badges are written once, the first time anyone opens the page
  if (!(await prisma.novaBadge.count())) await seedBadges()
  const [layers, log, badges, points, company] = await Promise.all([
    prisma.novaSetting.findMany({ orderBy: [{ scope: 'asc' }, { createdAt: 'asc' }] }),
    prisma.novaSettingLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.novaBadge.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.novaPoint.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
    settingsFor({}),
  ])
  // S2137 (23/12): the ledger shows the child's name and who gave the point — and only children of the viewer's places (it listed every branch)
  const places = await requestPlaces(session.user)
  const kids = await prisma.student.findMany({ where: { id: { in: [...new Set(points.map((x) => x.studentId))] }, ...studentWhere(places) }, select: { id: true, firstName: true, lastName: true } })
  const kid = new Map(kids.map((k) => [k.id, `${k.firstName} ${k.lastName}`.trim()]))
  const givers = await staffNames(points.map((x) => x.byId ?? '').filter(Boolean))
  const shown = points.filter((x) => kid.has(x.studentId)).slice(0, 100).map((x) => ({ ...x, childName: kid.get(x.studentId)!, byName: x.byId ? givers.get(x.byId) ?? null : null }))
  return successResponse({ on: await novaOn(), layers, log, badges, points: shown, company, canEdit: checkPermission(session.user.role, 'gamification', 'approve') })
}

const put = z.object({ scope: z.enum(SCOPES), scopeId: z.string().min(1).max(191), data: z.unknown(), fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(), toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish() })

async function mayEditScope(user: { id: string; role: string }, scope: string, scopeId: string) {
  const places = await requestPlaces(user as never)
  if (scope === 'COMPANY' || scope === 'TRACK') return places.all
  if (scope === 'CAMPUS') return places.all || places.campusIds.includes(scopeId)
  if (scope === 'GROUP') return canSeeGroup(user as never, scopeId)
  return canSeeStudent(user as never, scopeId)
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'approve')) return errors.forbidden()
  const p = put.safeParse(await req.json().catch(() => ({})))
  if (!p.success) return errors.validation(p.error)
  const scopeId = p.data.scope === 'COMPANY' ? 'ALL' : p.data.scopeId
  if (!(await mayEditScope(session.user, p.data.scope, scopeId))) return errors.forbidden()
  try {
    return successResponse(await saveLayer({ ...(p.data as { scope: (typeof SCOPES)[number]; data: unknown; fromDate?: string | null; toDate?: string | null }), scopeId, byId: session.user.id }))
  } catch { return errors.badRequest('Check the settings · راجع الإعدادات') }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const b = await req.json().catch(() => ({})) as { act?: string; data?: unknown; studentId?: string; logId?: string; pointId?: string; xp?: number }
  if (b.act === 'preview') {
    if (!checkPermission(session.user.role, 'gamification', 'read')) return errors.forbidden()
    const s = layer(await settingsFor({ studentId: b.studentId }), b.data ?? {})
    const xp = Math.max(0, Math.min(1_000_000, Number(b.xp ?? 0)))
    const r = rankOf(s, xp)
    return successResponse({ rank: r.rank, next: r.next, progress: r.progress, left: r.left, stars: r.stars, legend: r.legend, youngUpTo: s.youngUpTo })
  }
  if (!checkPermission(session.user.role, 'gamification', 'approve')) return errors.forbidden()
  if (b.act === 'restore' && b.logId) {
    const l = await prisma.novaSettingLog.findUnique({ where: { id: String(b.logId) } })
    if (!l || !(await mayEditScope(session.user, l.scope, l.scopeId))) return errors.forbidden()
    return successResponse(await restoreLog(l.id, session.user.id))
  }
  if (b.act === 'void' && b.pointId) {
    const pt = await prisma.novaPoint.findUnique({ where: { id: String(b.pointId) }, select: { studentId: true } })
    if (!pt || !(await canSeeStudent(session.user as never, pt.studentId))) return errors.forbidden()
    return successResponse({ voided: await voidPoint(String(b.pointId), session.user.id) })
  }
  if (b.act === 'seed') { await seedBadges(); return successResponse({ seeded: true }) }
  return errors.badRequest('Unknown action · طلب مش معروف')
}
