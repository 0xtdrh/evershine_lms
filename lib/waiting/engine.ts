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
import { FIRST_IN_LINE, offerGroup, offerOpen, priorityOf, type LeaveReason, type WaitingSource } from './rules'

type Db = Prisma.TransactionClient | typeof prisma
export type EventKind = 'JOIN' | 'MOVE' | 'OFFER' | 'TAKE' | 'REFUSE' | 'MISS' | 'SKIP' | 'PLACE' | 'LEAVE' | 'BACK' | 'ASK' | 'CALL' | 'NEAR' | 'REMIND'

/** Steps after which the family's customer file may be in another stage («مستنيين مكان»). */
const MOVES_FILE: readonly EventKind[] = ['JOIN', 'TAKE', 'PLACE', 'LEAVE', 'BACK']

/** The log never breaks the step itself. */
export async function logWaiting(rows: { entryId: string; studentId: string; kind: EventKind; detail?: Prisma.InputJsonValue; userId?: string | null }[], db: Db = prisma) {
  if (!rows.length) return
  await db.waitingEvent.createMany({ data: rows }).catch((e) => console.error('[WAITING_EVENT]', e))
  const moved = rows.filter((r) => MOVES_FILE.includes(r.kind)).map((r) => r.studentId)
  if (moved.length && db === prisma) await (await import('@/lib/crm/engine')).refreshFamilies(moved)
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
  // a child whose group we closed was told already
  if (!FIRST_IN_LINE.includes(i.source)) await (await import('./messages')).tellJoined(row.id)
  // S1003: the coming workshop of this line invites him too, while it has a seat
  await (await import('./workshop')).inviteLateJoiner(row.id)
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
  const rows = await prisma.waitingListEntry.findMany({ where: { AND: [where, { status: 'WAITING' }] }, select: { id: true, studentId: true, classSectionId: true, offerGroupId: true, offerUntil: true } })
  const now = new Date()
  const left: typeof rows = []
  for (const r of rows) {
    const c = await prisma.waitingListEntry.updateMany({ where: { id: r.id, status: 'WAITING' }, data: { status: 'CANCELLED', leftReason: reason, leftAt: now, offerUntil: null } })
    if (c.count) left.push(r)
  }
  await logWaiting(left.map((r) => ({ entryId: r.id, studentId: r.studentId, kind: 'LEAVE' as const, detail: { reason }, userId: userId ?? null })))
  // the seat kept for him goes to the next family
  const { offerNext } = await import('./offers')
  for (const r of left.filter((x) => offerGroup(x) && x.offerUntil && x.offerUntil > now)) await offerNext(r)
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

type Row = Pick<WaitingListEntry, 'id' | 'studentId' | 'subjectId' | 'levelId' | 'campusId' | 'createdAt' | 'priority'>
/** The same wait, for something else (the next month, another level): the date and the place in line stay; waiting there already = one row, with the better place of the two. */
async function moveRow(r: Row, to: { subjectId: string; levelId: string | null; classSectionId: string | null }, now: Date) {
  const twin = await prisma.waitingListEntry.findFirst({ where: { studentId: r.studentId, campusId: r.campusId, ...to, status: 'WAITING', id: { not: r.id } }, select: { id: true, createdAt: true, priority: true } })
  if (twin) {
    await prisma.waitingListEntry.update({ where: { id: twin.id }, data: { createdAt: r.createdAt < twin.createdAt ? r.createdAt : twin.createdAt, priority: Math.max(r.priority, twin.priority) } })
    await prisma.waitingListEntry.updateMany({ where: { id: r.id, status: 'WAITING' }, data: { status: 'CANCELLED', leftReason: 'SAME_WAIT', leftAt: now, offerUntil: null } })
  } else await prisma.waitingListEntry.updateMany({ where: { id: r.id, status: 'WAITING' }, data: { ...to, offeredAt: null, offerUntil: null } })
  await (await import('@/lib/bookings/quote')).forgetQuote({ waitingEntryId: r.id, status: 'WAITING' }, to.classSectionId ?? null)
  await prisma.courseBooking.updateMany({ where: { waitingEntryId: r.id, status: 'WAITING' }, data: { classSectionId: to.classSectionId, ...(to.levelId !== r.levelId && { levelId: to.levelId }), waitingEntryId: twin?.id ?? r.id } })
}

/**
 * The level test says another level than the one he waits for: he goes to the right queue with the date he joined (owner 14/12).
 * Only waits of the same course; nothing happens when he already learns in that level. A child with a seat offer open is left
 * to the desk: the family is deciding now.
 */
export async function moveLevel(i: { studentId: string; levelId: string }): Promise<number> {
  const to = await prisma.level.findUnique({ where: { id: i.levelId }, select: { name: true, subjectId: true, subject: { select: { name: true } } } })
  if (!to) return 0
  const rows = await prisma.waitingListEntry.findMany({ where: { studentId: i.studentId, status: 'WAITING', subjectId: to.subjectId, OR: [{ levelId: null }, { levelId: { not: i.levelId } }] }, orderBy: { createdAt: 'asc' }, include: { student: { select: { firstName: true } }, level: { select: { name: true } } } })
  if (!rows.length || (await prisma.studentEnrollment.count({ where: { studentId: i.studentId, status: 'ACTIVE', classSection: { levelId: i.levelId, kind: 'GROUP' } } }))) return 0
  const now = new Date(), name = rows[0].student.firstName
  for (const r of rows.filter((x) => offerOpen(x, now))) {
    await (await import('./offers')).tellDesk(r.campusId, r.id, {
      title: `${name}: the level test says ${to.name}`, message: `A seat is offered to him in ${r.level?.name ?? 'another level'} now. Call the family before they answer.`,
      titleAr: `${name}: اختبار المستوى طلّعه ${to.name}`, messageAr: `معروض عليه مكان في ${r.level?.name ?? 'مستوى تاني'} دلوقتي. كلّموا العيلة قبل ما يردوا.`,
    })
  }
  const move = rows.filter((x) => !offerOpen(x, now))
  if (!move.length) return 0
  const personKey = `s:${i.studentId}`
  for (const r of move) {
    await moveRow(r, { subjectId: to.subjectId, levelId: i.levelId, classSectionId: null }, now)
    // the times that suit him follow
    if (r.levelId && !(await prisma.scheduleWish.count({ where: { personKey, levelId: i.levelId, status: { in: ['OPEN', 'MATCHED'] } } }))) await prisma.scheduleWish.updateMany({ where: { personKey, levelId: r.levelId, status: 'OPEN' }, data: { levelId: i.levelId } })
  }
  await logWaiting(move.map((r) => ({ entryId: r.id, studentId: r.studentId, kind: 'MOVE' as const, detail: { level: to.name, fromLevel: r.level?.name ?? null } })))
  await (await import('@/lib/notifications/events')).notifyFamilies([i.studentId], 'WAITING_LIST', (s) => ({
    title: `${s.firstName} now waits for ${to.subject.name} — ${to.name}`, message: 'This is his level in the test. The date he joined the list stays the same.',
    titleAr: `${s.firstName} بقى في قايمة ${to.subject.name} — ${to.name}`, messageAr: 'ده المستوى اللي طلع في الاختبار. تاريخ دخول القايمة زي ما هو.', relatedId: move[0].id,
  })).catch((e) => console.error('[WAITING_LEVEL]', e))
  return move.length
}

/**
 * The group somebody waits for is closed (its month ended, or we cancelled it): nobody stays tied to a group that is gone.
 * The wait follows the group into its next month; with no next month it becomes a wait for any group of the level. The place
 * in line is the same date. A seat offered in the closed group ends (not a missed offer) and its family is told.
 */
export async function followQueue(groupId: string): Promise<number> {
  const now = new Date()
  await prisma.gatherOffer.updateMany({ where: { groupId, status: 'OFFERED' }, data: { status: 'CLOSED' } })
  const rows = await prisma.waitingListEntry.findMany({ where: { classSectionId: groupId, status: 'WAITING' }, orderBy: { createdAt: 'asc' }, select: { id: true, studentId: true, subjectId: true, levelId: true, campusId: true, createdAt: true, priority: true, offerUntil: true } })
  // children of the level's queue who were offered a seat here: they keep waiting for the level
  const guests = await prisma.waitingListEntry.findMany({ where: { offerGroupId: groupId, status: 'WAITING', offerUntil: { gt: now }, OR: [{ classSectionId: null }, { classSectionId: { not: groupId } }] }, select: { id: true, studentId: true, offerUntil: true } })
  if (!rows.length && !guests.length) return 0
  let next: string | null = groupId
  for (let i = 0; next && i < 24; i++) { // an old wait may be several months behind
    const g: { status: string; cancelledAt: Date | null } | null = await prisma.classSection.findUnique({ where: { id: next }, select: { status: true, cancelledAt: true } })
    if (g?.status === 'ACTIVE' && !g.cancelledAt) break
    const log: { newClassSectionId: string | null } | null = g?.cancelledAt ? null : await prisma.groupCycleLog.findFirst({ where: { classSectionId: next, type: 'MONTH_COMPLETED', newClassSectionId: { not: null } }, orderBy: { completedAt: 'desc' }, select: { newClassSectionId: true } })
    next = log?.newClassSectionId ?? null
  }
  if (next === groupId) return 0 // still open
  for (const r of rows) await moveRow(r, { subjectId: r.subjectId, levelId: r.levelId, classSectionId: next }, now)
  await prisma.waitingListEntry.updateMany({ where: { id: { in: guests.map((g) => g.id) }, status: 'WAITING' }, data: { offerUntil: null, offeredAt: null } })
  await logWaiting(rows.map((r) => ({ entryId: r.id, studentId: r.studentId, kind: 'MOVE' as const, detail: { from: groupId, to: next } })))
  const offered = [...rows, ...guests].filter((r) => r.offerUntil && r.offerUntil > now)
  if (offered.length) {
    const { notifyFamilies } = await import('@/lib/notifications/events')
    await notifyFamilies(offered.map((r) => r.studentId), 'SEAT_OFFER', (s) => ({
      title: `The seat kept for ${s.firstName} is not available any more`, message: 'This group has closed. Your place in line is the same, and we tell you when the next seat is free.',
      titleAr: `المكان اللي كان محجوز لـ ${s.firstName} مابقاش متاح`, messageAr: 'الجروب ده اتقفل. دورك زي ما هو، وهنبلغك أول ما مكان يفضى.', relatedId: groupId,
    })).catch((e) => console.error('[WAITING_FOLLOW]', e))
  }
  if (next) await (await import('./offers')).offerFreedSeats(next)
  return rows.length
}

/** Daily: waits still tied to a closed group (from before 14/12, or a close that was interrupted). */
export async function followClosedGroups() {
  const [groups, offers] = await Promise.all([
    prisma.waitingListEntry.findMany({ where: { status: 'WAITING', classSectionId: { not: null } }, distinct: ['classSectionId'], select: { classSectionId: true } }),
    prisma.waitingListEntry.findMany({ where: { status: 'WAITING', offerGroupId: { not: null }, offerUntil: { gt: new Date() } }, distinct: ['offerGroupId'], select: { offerGroupId: true } }),
  ])
  const closed = await prisma.classSection.findMany({ where: { id: { in: [...groups.map((g) => g.classSectionId!), ...offers.map((o) => o.offerGroupId!)] }, OR: [{ status: 'COMPLETED' }, { cancelledAt: { not: null } }] }, select: { id: true } })
  let moved = 0
  for (const g of closed) moved += await followQueue(g.id).catch((e) => { console.error('[WAITING_FOLLOW]', g.id, e); return 0 })
  return moved
}

/** The level once it is decided, and the staff's note. */
export const editEntry = (id: string, d: { levelId?: string | null; notes?: string }) =>
  prisma.waitingListEntry.update({ where: { id }, data: { ...(d.levelId !== undefined ? { levelId: d.levelId } : {}), ...(d.notes !== undefined ? { notes: d.notes || null } : {}) } })
