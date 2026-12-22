/**
 * POST /api/groups/[id]/attendance-help { code } — S32 (owner): the instructor cannot take attendance (group not started /
 * month complete) and taps «tell the management»: the branch managers + secretaries get ONE message (once a day per group).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { getTeacherByUserId, teacherCanAccessClassSection } from '@/lib/academic/teacher-scope'
import { managerUserIds, notifyUsers, placeDeskUserIds } from '@/lib/notifications/events'
import { rateLimit, HOUR } from '@/lib/rate-limit-db'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (s.user.role !== 'TEACHER') return errors.forbidden()
  const { id } = await params
  const t = await getTeacherByUserId(s.user.id)
  if (!t || !(await teacherCanAccessClassSection(t.id, id))) return errors.forbidden()
  const v = z.object({ code: z.enum(['GROUP_NOT_READY', 'CYCLE_FULL']) }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  if (!(await rateLimit(`att-help:${id}:${v.data.code}`, 1, 20 * HOUR)).ok) return successResponse({ sent: false, already: true })
  const g = await prisma.classSection.findUnique({ where: { id }, select: { className: true, campusId: true } })
  if (!g) return errors.notFound('Group')
  const tn = await prisma.teacher.findUnique({ where: { id: t.id }, select: { firstName: true, lastName: true, gender: true } })
  const who = `${tn?.firstName ?? ''} ${tn?.lastName ?? ''}`.trim()
  const why = v.data.code === 'CYCLE_FULL' ? { en: 'the month is complete (move it to next month)', ar: 'الشهر خلص (انقله للشهر الجاي)' } : { en: 'the group has not started (below its minimum)', ar: 'الجروب لسه مابدأش (أقل من الحد الأدنى)' }
  const to = [...new Set([...(await managerUserIds(g.campusId)), ...(await placeDeskUserIds(g.campusId))])]
  await notifyUsers(to, 'GROUP_ATTENDANCE_HELP', {
    title: `${who} cannot take attendance in ${g.className}`, titleAr: `${who} ${tn?.gender === 'FEMALE' ? 'مش قادرة' : 'مش قادر'} يسجّل حضور ${g.className}` /* FB22: her / him */,
    message: `Reason: ${why.en}.`, messageAr: `السبب: ${why.ar}.`, relatedId: id,
  }).catch(() => 0)
  return successResponse({ sent: true })
}
