/**
 * S2748 — the lesson plan tied to the rest of the system, server side: the family's session report and the absent child's lesson,
 * the last session for whoever teaches next (a substitute too), the plan's materials against the shelf, the partner's printed guide.
 * Rules: ./links-rules.ts. Reads only.
 */
import { prisma } from '@/lib/prisma'
import { cairoMidnight, cairoNextMidnight, cairoToday } from '@/lib/dates/cairo'
import { logsOf } from './engine'
import { fullest, leftParts, stockLines, taughtParts, type StockLine, type TaughtPart } from './links-rules'
import { materialsFor, readPlan, type LessonPlan } from './rules'

export interface Recap { parts: TaughtPart[]; parentMessage: string; homework: string }
/** What the class did that day in this curriculum session (null = no plan, or nobody followed it on the live screen). */
export async function recapOf(groupId: string, sessionId: string, day: string): Promise<Recap | null> {
  const lives = await prisma.liveClass.findMany({ where: { groupId, sessionId, startedAt: { gte: cairoMidnight(day), lt: cairoNextMidnight(day) } }, select: { id: true }, take: 10 })
  if (!lives.length) return null
  const plan = readPlan((await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { plan: true } }))?.plan)
  if (!plan) return null
  const best = fullest(await Promise.all(lives.map(async (l) => { const parts = taughtParts(plan, await logsOf(l.id)); return { parts, done: parts.length } })))
  return best && { parts: best.parts, parentMessage: plan.parentMessage, homework: plan.homework }
}
/** An absent child opens the lesson → the parts his group did without him. */
export async function missedOf(studentId: string, groupId: string, sessionId: string): Promise<TaughtPart[] | null> {
  const lives = await prisma.liveClass.findMany({ where: { groupId, sessionId }, orderBy: { startedAt: 'desc' }, take: 5, select: { startedAt: true } })
  if (!lives.length) return null
  const day = cairoToday(lives[0].startedAt)
  const rec = await prisma.enrollmentAttendanceRecord.findFirst({ where: { attendanceDate: new Date(`${day}T00:00:00.000Z`), studentEnrollment: { classSectionId: groupId, studentId } }, select: { status: true } })
  if (rec?.status !== 'ABSENT' && rec?.status !== 'EXCUSED') return null
  const r = await recapOf(groupId, sessionId, day)
  return r?.parts.length ? r.parts : null
}

export interface LastTime { by: string; date: string; left: ReturnType<typeof leftParts>; note: string | null }
/** The group's last live lesson before this one: what was left of its plan, and the instructor's note. null = nothing to say. */
export async function lastTime(groupId: string, before: { id: string; startedAt: Date }): Promise<LastTime | null> {
  const l = await prisma.liveClass.findFirst({ where: { groupId, id: { not: before.id }, startedAt: { lt: before.startedAt }, endedAt: { not: null } }, orderBy: { startedAt: 'desc' }, select: { id: true, sessionId: true, startedAt: true, startedById: true, feedbackNote: true } })
  if (!l) return null
  const plan = readPlan((await prisma.curriculumSession.findUnique({ where: { id: l.sessionId }, select: { plan: true } }))?.plan)
  const left = plan ? leftParts(plan, await logsOf(l.id)) : []
  if (!left.length && !l.feedbackNote) return null
  const { staffNames } = await import('@/lib/contacts/contact-log')
  return { by: (await staffNames([l.startedById])).get(l.startedById) ?? '—', date: cairoToday(l.startedAt), left, note: l.feedbackNote }
}

/** The plan's materials for so many children, with what the place's shelf is short of. */
export async function materialsAt(plan: LessonPlan, students: number, campusId: string): Promise<StockLine[]> {
  const needs = materialsFor(plan, students)
  if (!needs.length) return []
  const items = await prisma.invItem.findMany({ where: { isActive: true }, select: { id: true, nameAr: true, nameEn: true } })
  const known = stockLines(needs, items.map((i) => ({ ...i, have: 0 }))).some((x) => x.have !== null)
  if (!known) return stockLines(needs, [])
  const [stock, units] = await Promise.all([
    prisma.invStock.findMany({ where: { campusId }, select: { itemId: true, qty: true } }),
    prisma.invUnit.groupBy({ by: ['itemId'], where: { campusId, locType: 'PLACE', condition: { not: 'DAMAGED' } }, _count: { _all: true } }),
  ])
  return stockLines(needs, items.map((i) => ({ ...i, have: (stock.find((s) => s.itemId === i.id)?.qty ?? 0) + (units.find((u) => u.itemId === i.id)?._count._all ?? 0) })))
}
/** The plan of the session a group reaches at this number of its level. */
export async function planAt(groupId: string, levelSession: number): Promise<LessonPlan | null> {
  const { groupLessons } = await import('@/lib/lms/engine')
  const s = (await groupLessons(groupId).catch(() => null))?.sessions.find((x) => x.number === levelSession)
  return s ? readPlan((await prisma.curriculumSession.findUnique({ where: { id: s.id }, select: { plan: true } }))?.plan) : null
}
