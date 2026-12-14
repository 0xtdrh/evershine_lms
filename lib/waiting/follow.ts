/**
 * Waiting list, batch 5: the monthly call, and the children who will want a seat soon (they finish their level) — server.
 * Pure rules: follow-rules.ts.
 */
import { prisma } from '@/lib/prisma'
import { campusWhere, type Places } from '@/lib/places/rules'
import { callDue } from './follow-rules'

const DAY = 86_400_000

/** The last time somebody of the team really talked to the family of each child (a call with no answer is not talking). */
export async function lastTalks(studentIds: string[]): Promise<Map<string, Date>> {
  const out = new Map<string, Date>()
  if (!studentIds.length) return out
  const [calls, logs] = await Promise.all([
    prisma.waitingEvent.findMany({ where: { studentId: { in: studentIds }, kind: 'CALL' }, select: { studentId: true, createdAt: true, detail: true } }),
    prisma.contactLog.groupBy({ by: ['studentId'], where: { studentId: { in: studentIds }, auto: false, channel: { not: 'SYSTEM' }, reason: { not: 'WAITING' } }, _max: { createdAt: true } }),
  ])
  const add = (id: string | null, at: Date | null) => { if (id && at && at > (out.get(id) ?? new Date(0))) out.set(id, at) }
  for (const c of calls) if ((c.detail as { outcome?: string } | null)?.outcome !== 'NO_ANSWER') add(c.studentId, c.createdAt)
  for (const l of logs) add(l.studentId, l._max.createdAt)
  return out
}

/** «شغلك النهارده»: the children whose family is due a call; one call per child, however many queues he is in. */
export async function callsDue(places: Places): Promise<number> {
  const { waitingSettings } = await import('./queues')
  const [s, rows] = await Promise.all([waitingSettings(), prisma.waitingListEntry.findMany({ where: { status: 'WAITING', student: { isActive: true }, ...campusWhere(places) }, select: { studentId: true, createdAt: true, missedOffers: true } })])
  const now = new Date()
  const maybe = rows.filter((r) => callDue({ ...r, talkedAt: null }, s.callDays, now))
  const talked = await lastTalks([...new Set(maybe.map((r) => r.studentId))])
  return new Set(maybe.filter((r) => callDue({ ...r, talkedAt: talked.get(r.studentId) ?? null }, s.callDays, now)).map((r) => r.studentId)).size
}

/**
 * Children who finish the last month of their level in the next 30 days → the next level of the course, in the same place
 * (owner 14/12). «Expected», never counted as waiting; who waits for that level already, or said he stops, is left out.
 */
export async function demandSoon(places: Places, now = new Date()) {
  const groups = await prisma.classSection.findMany({
    where: { status: 'ACTIVE', isActive: true, cancelledAt: null, kind: 'GROUP', levelId: { not: null }, expectedEndDate: { gte: new Date(now.getTime() - 7 * DAY), lte: new Date(now.getTime() + 30 * DAY) }, ...campusWhere(places) },
    select: {
      id: true, campusId: true, currentCycleNumber: true, campus: { select: { name: true } },
      level: { select: { id: true, name: true, order: true, subjectId: true, numberOfMonths: true, pricingType: true, subject: { select: { name: true } } } },
      enrollments: { where: { status: 'ACTIVE' }, select: { studentId: true } },
    },
  })
  const last = groups.filter((g) => g.level && (g.level.pricingType === 'FULL_LEVEL' || g.currentCycleNumber >= (g.level.numberOfMonths ?? 1)))
  if (!last.length) return []
  const kids = last.flatMap((g) => g.enrollments.map((e) => e.studentId))
  const [levels, waits, stops] = await Promise.all([
    prisma.level.findMany({ where: { subjectId: { in: [...new Set(last.map((g) => g.level!.subjectId))] } }, orderBy: { order: 'asc' }, select: { id: true, name: true, order: true, subjectId: true } }),
    prisma.waitingListEntry.findMany({ where: { status: 'WAITING', studentId: { in: kids } }, select: { studentId: true, levelId: true } }),
    prisma.renewalRequest.findMany({ where: { classSectionId: { in: last.map((g) => g.id) }, status: 'NO' }, select: { studentId: true } }),
  ])
  const out = new Map<string, { campusId: string; branch: string; subjectId: string; levelId: string; course: string; level: string; from: string; students: Set<string> }>()
  for (const g of last) {
    const next = levels.find((l) => l.subjectId === g.level!.subjectId && l.order > g.level!.order)
    if (!next) continue
    const key = `${g.campusId}.${next.id}`
    const row = out.get(key) ?? { campusId: g.campusId, branch: g.campus.name, subjectId: next.subjectId, levelId: next.id, course: g.level!.subject.name, level: next.name, from: g.level!.name, students: new Set<string>() }
    for (const e of g.enrollments) if (!stops.some((s) => s.studentId === e.studentId) && !waits.some((w) => w.studentId === e.studentId && w.levelId === next.id)) row.students.add(e.studentId)
    out.set(key, row)
  }
  return [...out.values()].filter((r) => r.students.size).map(({ students, ...r }) => ({ ...r, count: students.size })).sort((a, b) => b.count - a.count)
}
export type DemandRow = Awaited<ReturnType<typeof demandSoon>>[number]
