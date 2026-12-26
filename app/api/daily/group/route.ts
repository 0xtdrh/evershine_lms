/**
 * N2: the instructor's view of a group in Nova Daily. GET = the person's groups (an instructor: his own; staff: the groups of
 * their places, max 200); GET ?groupId= = who played this week, streaks, the group's skills. nova_daily:read.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { canSeeGroup, groupWhere, requestPlaces } from '@/lib/places/server'
import { getTeacherByUserId, getTeacherClassSectionIds } from '@/lib/academic/teacher-scope'
import { groupView } from '@/lib/daily/insights'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'read')) return errors.forbidden()
  const groupId = req.nextUrl.searchParams.get('groupId')
  let mine: string[] | null = null
  if (session.user.role === 'TEACHER') { const t = await getTeacherByUserId(session.user.id); mine = t ? await getTeacherClassSectionIds(t.id) : [] }
  if (!groupId) {
    const where = mine ? { id: { in: mine }, status: 'ACTIVE' as const } : { status: 'ACTIVE' as const, isActive: true, kind: 'GROUP' as const, ...groupWhere(await requestPlaces(session.user as never)) }
    const groups = await prisma.classSection.findMany({ where: where as never, select: { id: true, className: true, sectionName: true }, orderBy: { className: 'asc' }, take: 200 })
    return successResponse({ groups: groups.map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName}`.trim() })) })
  }
  if (mine ? !mine.includes(groupId) : !(await canSeeGroup(session.user as never, groupId))) return errors.forbidden()
  return successResponse(await groupView(groupId))
}
