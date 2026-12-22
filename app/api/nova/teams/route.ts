/** G2: GET ?groupId= — this month's teams of a group with points per child (the group's instructor or staff who may see it). */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { canSeeGroup } from '@/lib/places/server'
import { getTeacherByUserId, teacherCanAccessClassSection } from '@/lib/academic/teacher-scope'
import { teams } from '@/lib/nova/challenges'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'read')) return errors.forbidden()
  const groupId = req.nextUrl.searchParams.get('groupId') ?? ''
  if (!groupId) return errors.badRequest('groupId')
  if (session.user.role === 'TEACHER') { const t = await getTeacherByUserId(session.user.id); if (!t || !(await teacherCanAccessClassSection(t.id, groupId))) return errors.forbidden() }
  else if (!(await canSeeGroup(session.user as never, groupId))) return errors.forbidden()
  return successResponse({ teams: await teams(groupId) })
}
