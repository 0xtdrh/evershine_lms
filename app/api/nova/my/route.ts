/** G2: GET ?studentId= (or the signed-in student) — the child's challenges with progress, its team this month, its group's place in the branch race. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { studentViewer } from '@/lib/students/access'
import { cairoToday } from '@/lib/dates/cairo'
import { childChallenges, race, teams } from '@/lib/nova/challenges'
import { thisWeek } from '@/lib/nova/challenges-rules'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  let id = req.nextUrl.searchParams.get('studentId') ?? ''
  if (!id && session.user.role === 'STUDENT') id = (await prisma.student.findFirst({ where: { userId: session.user.id }, select: { id: true } }))?.id ?? ''
  if (!id) return errors.badRequest('studentId')
  const v = await studentViewer(session.user as never, id)
  if (!v) return errors.forbidden()
  const challenges = await childChallenges(id)
  if (!challenges) return successResponse(null)
  const g = await prisma.studentEnrollment.findFirst({ where: { studentId: id, status: 'ACTIVE', classSection: { kind: { not: 'RECORDED' } } }, select: { classSectionId: true, classSection: { select: { campusId: true, className: true, sectionName: true } } } })
  let team = null, place = null
  if (g) {
    const t = (await teams(g.classSectionId)).find((x) => x.members.some((m) => m.id === id))
    team = t ? { nameAr: t.nameAr, nameEn: t.nameEn, score: t.score, members: t.members.map((m) => m.firstName) } : null
    const w = thisWeek(cairoToday())
    const r = await race(g.classSection.campusId, w.from, w.to)
    const me = r.find((x) => x.groupId === g.classSectionId)
    place = me ? { group: `${g.classSection.className} ${g.classSection.sectionName}`.trim(), place: me.place, of: r.length, toNext: me.toNext } : null
  }
  return successResponse({ challenges, team, place, viewer: v, studentId: id })
}
