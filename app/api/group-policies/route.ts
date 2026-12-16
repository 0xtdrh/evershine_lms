/**
 * GET    /api/group-policies — six phases E: how students enter groups and when groups may start, per scope (+ names to choose).
 * PUT    /api/group-policies — add / change one rule (Super Admin / Admin; "start anyway" is the Super Admin's switch).
 * DELETE /api/group-policies?id= — remove one. ?finished=1 (S1013) — remove every rule on a group that finished / closed / is gone.
 */

import { checkPermission } from '@/lib/rbac'
import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { policySchema } from '@/lib/groups/policy'

async function names(ruleGroupIds: string[] = []) {
  const [campuses, tracks, courses, levels, groups] = await Promise.all([
    prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.track.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.academicSubject.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.level.findMany({ where: { isActive: true }, select: { id: true, name: true, subject: { select: { name: true } } }, orderBy: { name: 'asc' } }),
    prisma.classSection.findMany({ where: { status: 'ACTIVE', isActive: true, kind: 'GROUP' }, select: { id: true, className: true, sectionName: true }, orderBy: { className: 'asc' }, take: 300 }),
  ])
  // rules review 15/12: a rule on a finished (or hidden) group showed its code — name those too, marked «finished»
  const known = new Set(groups.map((g) => g.id))
  const missing = [...new Set(ruleGroupIds)].filter((id) => !known.has(id))
  const old = missing.length
    ? await prisma.classSection.findMany({ where: { id: { in: missing } }, select: { id: true, className: true, sectionName: true, status: true } })
    : []
  const nameOfGroup = (g: { className: string | null; sectionName: string | null }) => [g.className, g.sectionName].filter(Boolean).join(' ')
  return {
    CAMPUS: campuses, TRACK: tracks, COURSE: courses,
    LEVEL: levels.map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}` })),
    GROUP: [
      ...groups.map((g) => ({ id: g.id, name: nameOfGroup(g) })),
      ...old.map((g) => ({ id: g.id, name: nameOfGroup(g), finished: true, ended: g.status === 'COMPLETED' ? 'COMPLETED' : 'CLOSED' })),
    ],
  }
}

/** S1013: rules on a group that is no longer running (finished, closed, cancelled or deleted). «Start anyway» rows stay unless Super Admin. */
async function finishedGroupRuleIds(superAdmin: boolean): Promise<string[]> {
  const rows = await prisma.groupPolicy.findMany({ where: { scopeType: 'GROUP', scopeId: { not: null } }, select: { id: true, scopeId: true, startAnyway: true } })
  if (!rows.length) return []
  const running = await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.scopeId as string) }, status: 'ACTIVE', isActive: true, cancelledAt: null }, select: { id: true } })
  const live = new Set(running.map((g) => g.id))
  return rows.filter((r) => !live.has(r.scopeId as string) && (superAdmin || r.startAnyway === null)).map((r) => r.id)
}

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  // test 15/12: the list holds every branch's rules + group names, and the page is for admins → not every instructor
  const denied = requirePermission(session.user.role as Role, 'group_entry', 'read') && requirePermission(session.user.role as Role, 'group_start', 'read')
  if (denied) return denied
  const rows = await prisma.groupPolicy.findMany({ orderBy: { createdAt: 'asc' } })
  const options = await names(rows.filter((r) => r.scopeType === 'GROUP' && r.scopeId).map((r) => r.scopeId as string))
  const finishedCount = (await finishedGroupRuleIds(session.user.role === 'SUPER_ADMIN')).length
  return successResponse({ rows, options, finishedCount, canEdit: ['SUPER_ADMIN', 'ADMIN'].includes(session.user.role), canStartAnyway: session.user.role === 'SUPER_ADMIN' })
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!checkPermission(session.user.role as never, 'platform_settings', 'update')) return errors.forbidden()
  const parsed = policySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const v = parsed.data
  const scopeId = v.scopeType === 'COMPANY' ? null : v.scopeId!
  const old = await prisma.groupPolicy.findFirst({ where: { scopeType: v.scopeType, scopeId } })
  // the owner's switch: only the Super Admin may change "start anyway"
  if (session.user.role !== 'SUPER_ADMIN' && v.startAnyway !== undefined && (v.startAnyway ?? null) !== (old?.startAnyway ?? null)) return errors.forbidden('Only the Super Admin changes "start anyway" · «يبدأ برضه» في إيد السوبر أدمن بس')
  const data = {
    scopeType: v.scopeType, scopeId, entry: v.entry ?? null, minStudents: v.minStudents ?? null, countPaidOnly: v.countPaidOnly ?? null,
    minPartPercent: v.minPartPercent ?? null, alertDays: v.alertDays ?? null, nextMonthKeepDays: v.nextMonthKeepDays ?? null,
    startAnyway: session.user.role === 'SUPER_ADMIN' ? v.startAnyway ?? null : old?.startAnyway ?? null,
  }
  const row = old ? await prisma.groupPolicy.update({ where: { id: old.id }, data }) : await prisma.groupPolicy.create({ data })
  return successResponse(row)
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!checkPermission(session.user.role as never, 'platform_settings', 'update')) return errors.forbidden()
  if (request.nextUrl.searchParams.get('finished') === '1') {
    const ids = await finishedGroupRuleIds(session.user.role === 'SUPER_ADMIN')
    if (ids.length) await prisma.groupPolicy.deleteMany({ where: { id: { in: ids } } })
    return successResponse({ removed: ids.length })
  }
  const id = request.nextUrl.searchParams.get('id') ?? ''
  const row = await prisma.groupPolicy.findUnique({ where: { id } })
  if (!row) return errors.notFound('Rule')
  if (row.startAnyway !== null && session.user.role !== 'SUPER_ADMIN') return errors.forbidden()
  await prisma.groupPolicy.delete({ where: { id } })
  return successResponse({ ok: true })
}
