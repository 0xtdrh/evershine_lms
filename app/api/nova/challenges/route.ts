/**
 * G2: GET = challenges (newest first) + claims waiting + the ready list (gamification:read; an instructor sees his groups' and
 * the company / branch ones). POST { ...challenge } or { ready: index, scope, scopeId } — gamification:create; COMPANY / CAMPUS
 * need gamification:approve, and COMPANY also needs every place (owner 22/12); GROUP = a group the person may see (an instructor: his own).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, errors, errorResponse, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { canSeeGroup, loadPlaces, requestPlaces } from '@/lib/places/server'
import { getTeacherByUserId, getTeacherClassSectionIds } from '@/lib/academic/teacher-scope'
import { novaOn } from '@/lib/nova/engine'
import { createChallenge, startReady } from '@/lib/nova/challenges'
import { readyList } from '@/lib/nova/challenges-rules'

async function myGroupIds(user: { id: string; role: string }) {
  if (user.role !== 'TEACHER') return null
  const t = await getTeacherByUserId(user.id)
  return t ? getTeacherClassSectionIds(t.id) : []
}

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'read')) return errors.forbidden()
  const mine = await myGroupIds(session.user)
  const places = await requestPlaces(session.user as never)
  const all = await prisma.novaChallenge.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
  const groupCampus = new Map((await prisma.classSection.findMany({ where: { id: { in: all.filter((c) => c.scope === 'GROUP').map((c) => c.scopeId) } }, select: { id: true, campusId: true, className: true, sectionName: true } })).map((g) => [g.id, g]))
  const visible = all.filter((c) => c.scope === 'COMPANY' || (c.scope === 'CAMPUS' ? places.all || places.campusIds.includes(c.scopeId) : mine ? mine.includes(c.scopeId) : places.all || places.campusIds.includes(groupCampus.get(c.scopeId)?.campusId ?? '')))
  const claims = await prisma.novaChallengeEntry.findMany({ where: { status: 'CLAIMED', challengeId: { in: visible.map((c) => c.id) } }, orderBy: { createdAt: 'asc' }, take: 100 })
  const kids = await prisma.student.findMany({ where: { id: { in: claims.map((c) => c.studentId) } }, select: { id: true, firstName: true, lastName: true } })
  const counts = await prisma.novaChallengeEntry.groupBy({ by: ['challengeId'], where: { status: 'DONE', challengeId: { in: visible.map((c) => c.id) } }, _count: { _all: true } })
  return successResponse({
    on: await novaOn(),
    challenges: visible.map((c) => ({ ...c, groupName: c.scope === 'GROUP' ? (groupCampus.get(c.scopeId) ? `${groupCampus.get(c.scopeId)!.className} ${groupCampus.get(c.scopeId)!.sectionName}`.trim() : null) : null, done: counts.find((x) => x.challengeId === c.id)?._count._all ?? 0 })),
    claims: claims.map((e) => ({ ...e, child: kids.find((k) => k.id === e.studentId) ?? null, challenge: visible.find((c) => c.id === e.challengeId)?.titleAr ?? '' })),
    ready: readyList(), canCompany: checkPermission(session.user.role, 'gamification', 'approve'), canEveryone: checkPermission(session.user.role, 'gamification', 'approve') && (await loadPlaces(session.user as never)).all,
  })
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'create')) return errors.forbidden()
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const scope = String(b.scope ?? 'COMPANY') as 'COMPANY' | 'CAMPUS' | 'GROUP'
  const scopeId = scope === 'COMPANY' ? 'ALL' : String(b.scopeId ?? '')
  if (scope !== 'GROUP' && !checkPermission(session.user.role, 'gamification', 'approve')) return errorResponse('FORBIDDEN', 'Only for one of your groups · لجروب من جروباتك بس', 403)
  if (scope === 'CAMPUS') { const p = await requestPlaces(session.user as never); if (!p.all && !p.campusIds.includes(scopeId)) return errors.forbidden() }
  // owner 22/12: a challenge for the WHOLE company only from someone who works in every place (a branch manager has approve, but one branch)
  if (scope === 'COMPANY' && !(await loadPlaces(session.user as never)).all) return errorResponse('FORBIDDEN', 'Only for your own branch or groups · لفرعك أو جروباتك بس', 403)
  if (scope === 'GROUP') {
    const mine = await myGroupIds(session.user)
    if (mine ? !mine.includes(scopeId) : !(await canSeeGroup(session.user as never, scopeId))) return errors.forbidden()
  }
  try {
    const c = typeof b.ready === 'number' ? await startReady(b.ready, scope, scopeId, session.user.id) : await createChallenge({ ...b, scope, scopeId }, session.user.id)
    return c ? createdResponse(c) : errors.badRequest('Unknown ready challenge · تحدي جاهز مش معروف')
  } catch (e) {
    const issue = (e as { issues?: { message: string }[] }).issues?.[0]?.message
    return errors.badRequest(issue ?? 'Check the challenge · راجع التحدي')
  }
}
