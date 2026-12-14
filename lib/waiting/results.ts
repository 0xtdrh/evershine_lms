/**
 * Waiting list, batch 5: what came out of it (the «Results» tab) and «seats we are missing» on the manager's home — server.
 * Money is added only for who may see it (the caller decides).
 */
import { prisma } from '@/lib/prisma'
import { campusWhere, type Places } from '@/lib/places/rules'
import { demandSoon } from './follow'
import { RESULT_DAYS, resultsOf } from './follow-rules'
import { queues } from './queues'
import { waitingCount } from './count'

const DAY = 86_400_000

export async function waitingResults(places: Places, days: number) {
  const span = (RESULT_DAYS as readonly number[]).includes(days) ? days : 90
  const from = new Date(Date.now() - span * DAY)
  const where = campusWhere(places)
  const [rows, events, now, soon] = await Promise.all([
    prisma.waitingListEntry.findMany({ where: { ...where, OR: [{ createdAt: { gte: from } }, { placedAt: { gte: from } }, { leftAt: { gte: from } }] }, select: { createdAt: true, status: true, placedAt: true, leftAt: true, leftReason: true } }),
    prisma.waitingEvent.findMany({ where: { createdAt: { gte: from }, kind: { in: ['OFFER', 'TAKE', 'REFUSE', 'MISS'] } }, select: { kind: true, entryId: true } }),
    waitingCount(where), demandSoon(places),
  ])
  // the log keeps plain ids: only the rows of these places
  const mine = new Set((await prisma.waitingListEntry.findMany({ where: { ...where, id: { in: [...new Set(events.map((e) => e.entryId))] } }, select: { id: true } })).map((e) => e.id))
  const n = (k: string) => events.filter((e) => e.kind === k && mine.has(e.entryId)).length
  return { days: span, waiting: now, ...resultsOf(rows, from), offers: { made: n('OFFER'), taken: n('TAKE'), refused: n('REFUSE'), missed: n('MISS') }, soon }
}
export type WaitingResults = Awaited<ReturnType<typeof waitingResults>>

/** «أماكن ناقصة»: the queues that make a group now, with the month's income when `money`, and where nobody can teach it. */
export async function waitingNeeds(places: Places, money: boolean) {
  const ready = (await queues(places)).filter((q) => q.level && (q.state === 'READY' || (q.confirmed ?? 0) >= q.needed))
  const shown = ready.slice(0, 4)
  const { cyclePrice } = await import('@/lib/pricing/group-price')
  const { qualifiedIn } = await import('./times')
  const rows = await Promise.all(shown.map(async (q) => {
    const level = await prisma.level.findUnique({ where: { id: q.level!.id } })
    return {
      key: q.key, course: q.course.name, level: q.level!.name, branch: q.campus.name, waiting: q.waiting, needed: q.needed,
      income: money && level ? q.waiting * (await cyclePrice(level, q.campus.id)) : null,
      noTeacher: !(await qualifiedIn({ campusId: q.campus.id, subjectId: q.course.id, levelId: q.level!.id })).length,
    }
  }))
  return { total: ready.length, rows, waiting: await waitingCount(campusWhere(places)) }
}
export type WaitingNeeds = Awaited<ReturnType<typeof waitingNeeds>>
