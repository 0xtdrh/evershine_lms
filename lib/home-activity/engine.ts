/**
 * S639 «do it at home» (owner 9/12) — the engine: write it on a curriculum session (editors), switch it off for one group
 * (the instructor), what a child's family sees (the last session held in each of his groups — also when he was absent),
 * «we did it 👍», and how many families did it per session (for the instructor). Pure rules in rules.ts. Server-only.
 */

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { readHomeActivity, offSet, toggleOff, type HomeActivity } from './rules'

type Viewer = { canEdit: boolean; canApprove: boolean }
export class HomeActivityError extends Error { constructor(m: string, public code: string, public status = 400) { super(m) } }

/** Curriculum editors (like the lesson gate: a setting that may change on a published version too). null clears it. */
export async function setHomeActivity(v: Viewer, sessionId: string, a: HomeActivity | null) {
  if (!v.canEdit && !v.canApprove) throw new HomeActivityError('You cannot change the curriculum · مش مسموح لك تعدّل المنهج', 'FORBIDDEN', 403)
  const s = await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { id: true } })
  if (!s) throw new HomeActivityError('Session not found', 'NOT_FOUND', 404)
  await prisma.curriculumSession.update({ where: { id: sessionId }, data: { homeActivity: a ? (a as unknown as Prisma.InputJsonValue) : Prisma.DbNull } })
  return { ok: true }
}

/** The instructor switches one session's activity off / on for his group (canManageGroupLessons is checked by the route). */
export async function setGroupOff(groupId: string, sessionNumber: number, off: boolean) {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { homeActivityOff: true } })
  if (!g) throw new HomeActivityError('Group not found', 'NOT_FOUND', 404)
  const list = toggleOff(g.homeActivityOff, sessionNumber, off)
  await prisma.classSection.update({ where: { id: groupId }, data: { homeActivityOff: list.length ? list : Prisma.DbNull } })
  return { off: list }
}

export interface ChildHomeActivity extends HomeActivity {
  groupId: string
  group: string
  sessionId: string
  sessionNumber: number
  sessionTitle: string
  done: boolean
}

/** For each active group of the child: the activity of the last session held (if written and not switched off). */
export async function childHomeActivities(studentId: string): Promise<ChildHomeActivity[]> {
  const enr = await prisma.studentEnrollment.findMany({ where: { studentId, status: 'ACTIVE', classSection: { status: 'ACTIVE' } }, select: { classSectionId: true } })
  const { groupLessons } = await import('@/lib/lms/engine')
  const out: ChildHomeActivity[] = []
  for (const e of enr) {
    const gl = await groupLessons(e.classSectionId).catch(() => null)
    const cur = gl?.sessions.find((s) => s.current)
    if (!gl || !cur) continue
    const [row, g, done] = await Promise.all([
      prisma.curriculumSession.findUnique({ where: { id: cur.id }, select: { homeActivity: true } }),
      prisma.classSection.findUnique({ where: { id: e.classSectionId }, select: { homeActivityOff: true } }),
      prisma.homeActivityDone.count({ where: { studentId, curriculumSessionId: cur.id } }),
    ])
    const a = readHomeActivity(row?.homeActivity)
    if (!a || offSet(g?.homeActivityOff).has(cur.number)) continue
    out.push({ ...a, groupId: gl.group.id, group: gl.group.label, sessionId: cur.id, sessionNumber: cur.number, sessionTitle: cur.titleAr || cur.titleEn, done: done > 0 })
  }
  return out
}

/** «we did it 👍» — only for the activity the family is shown now (never any session id sent by the browser). */
export async function markDone(byUserId: string, studentId: string, sessionId: string) {
  const a = (await childHomeActivities(studentId)).find((x) => x.sessionId === sessionId)
  if (!a) throw new HomeActivityError('This activity is not open now · النشاط ده مش متاح دلوقتي', 'NOT_OPEN', 409)
  await prisma.homeActivityDone.upsert({
    where: { studentId_curriculumSessionId: { studentId, curriculumSessionId: sessionId } },
    create: { studentId, classSectionId: a.groupId, curriculumSessionId: sessionId, byUserId },
    update: {},
  })
  return { ok: true }
}

/** For the instructor panel: per curriculum session of the group, how many children's families did it. */
export async function groupDoneCounts(groupId: string): Promise<Record<string, number>> {
  const rows = await prisma.homeActivityDone.groupBy({ by: ['curriculumSessionId'], where: { classSectionId: groupId }, _count: { _all: true } })
  return Object.fromEntries(rows.map((r) => [r.curriculumSessionId, r._count._all]))
}
