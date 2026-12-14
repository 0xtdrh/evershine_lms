/**
 * Waiting list — the ONE door in and out (owner 14/12, docs/design-waiting-list.md). Pure rules: ./rules.ts.
 * Nothing else writes WaitingListEntry (tests/waiting-rules.test.ts looks for a write outside lib/waiting).
 * - joinQueue: one row per child + level + place (+ group, when he waits for a full group); asking again returns the same row.
 * - placeInQueue: the child got a seat → every wait it answers is closed as PLACED.
 * - leaveQueue: out without a seat, always with a reason; a seat that was kept for him goes to the next family.
 * Every step is written in WaitingEvent.
 */
import type { Prisma, WaitingListEntry } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { priorityOf, type LeaveReason, type WaitingSource } from './rules'

type Db = Prisma.TransactionClient | typeof prisma
export type EventKind = 'JOIN' | 'OFFER' | 'TAKE' | 'REFUSE' | 'MISS' | 'PLACE' | 'LEAVE' | 'BACK'

/** The log never breaks the step itself. */
export async function logWaiting(rows: { entryId: string; studentId: string; kind: EventKind; detail?: Prisma.InputJsonValue; userId?: string | null }[], db: Db = prisma) {
  if (rows.length) await db.waitingEvent.createMany({ data: rows }).catch((e) => console.error('[WAITING_EVENT]', e))
}

export interface JoinInput {
  studentId: string
  subjectId: string
  levelId: string | null
  campusId: string
  /** waits for this full group; null = any group of the level */
  classSectionId?: string | null
  source: WaitingSource
  notes?: string | null
  userId: string
}

/** Into the queue. Asking twice (booking + map + desk) is the same wait: the first row stays, with its place in line. */
export async function joinQueue(i: JoinInput): Promise<{ id: string; created: boolean }> {
  const same = { studentId: i.studentId, subjectId: i.subjectId, levelId: i.levelId, campusId: i.campusId, classSectionId: i.classSectionId ?? null, status: 'WAITING' as const }
  const priority = priorityOf(i.source)
  const first = () => prisma.waitingListEntry.findFirst({ where: same, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, priority: true } })
  const keep = async (e: { id: string; priority: number }) => {
    // he already waited here and now we cancelled his group: he moves to the front
    if (priority > e.priority) await prisma.waitingListEntry.update({ where: { id: e.id }, data: { priority, source: i.source } })
    return { id: e.id, created: false }
  }
  const old = await first()
  if (old) return keep(old)
  const row = await prisma.waitingListEntry.create({ data: { ...same, priority, source: i.source, notes: i.notes?.trim() || null, createdById: i.userId }, select: { id: true } })
  // two requests at the same moment: both look after writing, the later one steps back
  const winner = await first()
  if (winner && winner.id !== row.id) {
    await prisma.waitingListEntry.deleteMany({ where: { id: row.id } })
    return keep(winner)
  }
  await logWaiting([{ entryId: row.id, studentId: i.studentId, kind: 'JOIN', detail: { source: i.source }, userId: i.userId }])
  return { id: row.id, created: true }
}

/** The child has a seat in a group of this course: his waits for the same level (or «level not decided yet») are answered. */
export async function placeInQueue(i: { studentId: string; subjectId: string; levelId: string | null; groupId: string; userId?: string | null }, db: Db = prisma) {
  const open = await db.gatherOffer.findMany({ where: { studentId: i.studentId, status: 'OFFERED' }, select: { id: true, groupId: true, gatheringId: true } })
  if (open.length) {
    const sameLevel = new Set((await db.groupGathering.findMany({ where: { id: { in: open.map((o) => o.gatheringId) }, ...(i.levelId ? { levelId: i.levelId } : {}) }, select: { id: true } })).map((g) => g.id))
    for (const o of open.filter((x) => sameLevel.has(x.gatheringId))) await db.gatherOffer.updateMany({ where: { id: o.id, status: 'OFFERED' }, data: { status: o.groupId === i.groupId ? 'ACCEPTED' : 'CLOSED', answeredAt: new Date(), answeredById: i.userId ?? null } })
  }
  const rows = await db.waitingListEntry.findMany({
    where: { studentId: i.studentId, status: 'WAITING', subjectId: i.subjectId, OR: [{ levelId: null }, { levelId: i.levelId }] },
    select: { id: true, studentId: true },
  })
  if (!rows.length) return 0
  await db.waitingListEntry.updateMany({ where: { id: { in: rows.map((r) => r.id) }, status: 'WAITING' }, data: { status: 'PLACED', placedClassSectionId: i.groupId, placedAt: new Date(), offerUntil: null } })
  await logWaiting(rows.map((r) => ({ entryId: r.id, studentId: r.studentId, kind: 'PLACE' as const, detail: { groupId: i.groupId }, userId: i.userId ?? null })), db)
  return rows.length
}

/**
 * One wait is answered by a seat. `offered` = only while the seat offer is still open (the answer to an offer: the first
 * press wins, a late one gets false).
 */
export async function placeEntry(entryId: string, groupId: string, userId: string | null, opts: { offered?: boolean } = {}): Promise<boolean> {
  const e = await prisma.waitingListEntry.findUnique({ where: { id: entryId }, select: { studentId: true, subjectId: true, levelId: true } })
  if (!e) return false
  const c = await prisma.waitingListEntry.updateMany({
    where: { id: entryId, status: 'WAITING', ...(opts.offered ? { offerUntil: { gt: new Date() } } : {}) },
    data: { status: 'PLACED', placedClassSectionId: groupId, placedAt: new Date(), offerUntil: null },
  })
  if (!c.count) return false
  await logWaiting([{ entryId, studentId: e.studentId, kind: opts.offered ? 'TAKE' : 'PLACE', detail: { groupId }, userId }])
  // he may wait for the same level in another row too (a full group + «any group»)
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { levelId: true } })
  await placeInQueue({ studentId: e.studentId, subjectId: e.subjectId, levelId: g?.levelId ?? e.levelId, groupId, userId })
  return true
}

/** Out of the queue without a seat. Returns how many left now (a second press = 0). */
export async function leaveQueue(where: Prisma.WaitingListEntryWhereInput, reason: LeaveReason, userId?: string | null) {
  const rows = await prisma.waitingListEntry.findMany({ where: { AND: [where, { status: 'WAITING' }] }, select: { id: true, studentId: true, classSectionId: true, offerUntil: true } })
  const now = new Date()
  const left: typeof rows = []
  for (const r of rows) {
    const c = await prisma.waitingListEntry.updateMany({ where: { id: r.id, status: 'WAITING' }, data: { status: 'CANCELLED', leftReason: reason, leftAt: now, offerUntil: null } })
    if (c.count) left.push(r)
  }
  await logWaiting(left.map((r) => ({ entryId: r.id, studentId: r.studentId, kind: 'LEAVE' as const, detail: { reason }, userId: userId ?? null })))
  // the seat kept for him goes to the next family
  for (const g of new Set(left.filter((r) => r.classSectionId && r.offerUntil && r.offerUntil > now).map((r) => r.classSectionId!))) {
    await (await import('./offers')).offerFreedSeats(g)
  }
  return left.length
}

/** The student stopped with TechNova: his waits, and the bookings that were waiting for a place, are closed. */
export async function studentLeft(studentId: string, userId: string) {
  const ids = (await prisma.waitingListEntry.findMany({ where: { studentId, status: 'WAITING' }, select: { id: true } })).map((e) => e.id)
  if (!ids.length) return 0
  await prisma.courseBooking.updateMany({ where: { waitingEntryId: { in: ids }, status: 'WAITING' }, data: { status: 'CANCELLED', reason: 'The student left TechNova · الطالب ساب TechNova' } })
  // a seat kept for him in a group that is being completed
  await prisma.gatherOffer.updateMany({ where: { studentId, status: 'OFFERED' }, data: { status: 'CLOSED' } })
  return leaveQueue({ id: { in: ids } }, 'STUDENT_LEFT', userId)
}

/** Staff put a removed entry back: the same row, its old place in line. */
export async function backInQueue(e: Pick<WaitingListEntry, 'id' | 'studentId'>, userId: string) {
  const c = await prisma.waitingListEntry.updateMany({ where: { id: e.id, status: 'CANCELLED' }, data: { status: 'WAITING', leftReason: null, leftAt: null, missedOffers: 0, offeredAt: null, offerUntil: null } })
  if (c.count) await logWaiting([{ entryId: e.id, studentId: e.studentId, kind: 'BACK', userId }])
  return c.count
}

/** The level once it is decided, and the staff's note. */
export const editEntry = (id: string, d: { levelId?: string | null; notes?: string }) =>
  prisma.waitingListEntry.update({ where: { id }, data: { ...(d.levelId !== undefined ? { levelId: d.levelId } : {}), ...(d.notes !== undefined ? { notes: d.notes || null } : {}) } })
