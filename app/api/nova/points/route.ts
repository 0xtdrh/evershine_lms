/**
 * G1 (S1572): POST /api/nova/points { groupId, studentId, kind: STAR | HELPER | PROJECT, day? } — the instructor's ⭐ beside a
 * child's name. gamification:create; an instructor only in his own groups (or a group he covers that day). Limits from the
 * settings: stars per session (group + day), helpers per child per week. GET ?groupId=&day= → the ones given (to colour the ⭐).
 */
import { realDay } from '@/lib/validation/day'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getTeacherByUserId, teacherCanAccessClassSection } from '@/lib/academic/teacher-scope'
import { canSeeGroup } from '@/lib/places/server'
import { give, novaOn, settingsFor } from '@/lib/nova/engine'

async function mayUseGroup(user: { id: string; role: string }, groupId: string) {
  if (user.role === 'TEACHER') {
    const t = await getTeacherByUserId(user.id)
    return !!t && (await teacherCanAccessClassSection(t.id, groupId))
  }
  return canSeeGroup(user as never, groupId)
}

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'create')) return errors.forbidden()
  const groupId = req.nextUrl.searchParams.get('groupId') ?? ''
  const day = req.nextUrl.searchParams.get('day') || cairoToday()
  if (!groupId || !(await mayUseGroup(session.user, groupId))) return errors.forbidden()
  if (!(await novaOn())) return successResponse({ on: false, given: [] })
  const rows = await prisma.novaPoint.findMany({ where: { groupId, day, source: { in: ['STAR', 'HELPER', 'PROJECT'] }, voidedAt: null }, select: { studentId: true, source: true } })
  return successResponse({ on: true, given: rows })
}

const body = z.object({ groupId: z.string().min(1), studentId: z.string().min(1), kind: z.enum(['STAR', 'HELPER', 'PROJECT']), day: realDay().optional() })

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'create')) return errors.forbidden()
  const p = body.safeParse(await req.json().catch(() => ({})))
  if (!p.success) return errors.validation(p.error)
  const { groupId, studentId, kind } = p.data
  const day = p.data.day ?? cairoToday()
  if (day > cairoToday()) return errors.badRequest('Not in the future · مش لبكرة')
  if (!(await novaOn())) return errorResponse('MODULE_OFF', 'Nova is switched off · نوفا مقفولة', 409)
  if (!(await mayUseGroup(session.user, groupId))) return errors.forbidden()
  const inGroup = await prisma.studentEnrollment.count({ where: { classSectionId: groupId, studentId, status: 'ACTIVE' } })
  if (!inGroup) return errors.badRequest('Not in this group · مش في الجروب ده')
  const s = await settingsFor({ studentId, groupId, day })
  if (kind === 'STAR') {
    const n = await prisma.novaPoint.count({ where: { groupId, day, source: 'STAR', voidedAt: null } })
    if (n >= s.teacher.starsPerSession) return errorResponse('LIMIT', `At most ${s.teacher.starsPerSession} stars a session · ${s.teacher.starsPerSession} نجوم بالكتير في الحصة`, 409)
  }
  if (kind === 'HELPER') {
    const from = new Date(`${day}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 6)
    const n = await prisma.novaPoint.count({ where: { studentId, source: 'HELPER', day: { gte: from.toISOString().slice(0, 10), lte: day }, voidedAt: null } })
    if (n >= s.teacher.helpersPerWeek) return errorResponse('LIMIT', `At most ${s.teacher.helpersPerWeek} a week for this child · ${s.teacher.helpersPerWeek} في الأسبوع بالكتير للطفل ده`, 409)
  }
  const row = await give({ studentId, groupId, day, source: kind, refKey: `${kind}:${groupId}:${day}:${studentId}`, byId: session.user.id })
  if (!row) return errorResponse('ALREADY', 'Already given today · اتدّت النهارده', 409)
  return successResponse({ given: true, xp: row.xp })
}
