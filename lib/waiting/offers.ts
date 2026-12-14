/**
 * Waiting list — seats offered to the queue of a full group (registration د6 S421, moved here 14/12). Pure rules: ./rules.ts.
 * - offerFreedSeats: the free seats of one group go to the next children in line; the seat is kept for them for N hours.
 * - expireOffers: no answer → the seat goes to the next family, the child keeps his place, two in a row = the desk calls.
 * - answerSeat: the family (parent home) or the desk on the phone takes the seat or leaves it.
 * One child has ONE open offer: the offers of a group that is being completed (GatherOffer) are looked at too, and
 * lib/groups/gathering.ts looks at these.
 */
import { prisma } from '@/lib/prisma'
import { logWaiting, placeEntry } from './engine'
import { MAX_MISSED, TURN_ORDER, whoToOffer } from './rules'

const H = 3_600_000
const siteUrl = () => (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')
const labelOf = (g: { className: string; sectionName: string | null } | null | undefined) => (g ? [g.className, g.sectionName].filter(Boolean).join(' ') : '')
const at = (d: Date, ar: boolean) => d.toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })

export class WaitingError extends Error {
  constructor(public code: string, message: string, public status = 409) { super(message) }
}
const ended = () => new WaitingError('NO_OFFER', 'This seat offer has ended · عرض المكان ده خلص')

/** Of these children, who cannot be offered a seat of this level now: an open offer somewhere, or already in a group of the level. */
export async function busyChildren(studentIds: string[], levelId: string | null): Promise<Set<string>> {
  if (!studentIds.length) return new Set()
  const now = new Date()
  const [gather, seats, inGroup] = await Promise.all([
    prisma.gatherOffer.findMany({ where: { studentId: { in: studentIds }, status: 'OFFERED', offerUntil: { gt: now } }, select: { studentId: true } }),
    prisma.waitingListEntry.findMany({ where: { studentId: { in: studentIds }, status: 'WAITING', offerUntil: { gt: now }, levelId }, select: { studentId: true } }),
    levelId ? prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] }, classSection: { levelId, status: 'ACTIVE' } }, select: { studentId: true } }) : [],
  ])
  return new Set([...gather, ...seats, ...inGroup].map((x) => x.studentId))
}

/** The desk that works on this queue. */
async function tellDesk(campusId: string, entryId: string, t: { title: string; titleAr: string; message: string; messageAr: string }) {
  const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
  await notifyUsers(await usersWithPermission('waiting_list', 'update', campusId), 'WAITING_CALL', { ...t, relatedId: entryId })
}

/** A seat is free in this group: offer it to the next children in line (never throws). */
export async function offerFreedSeats(groupId: string) {
  try {
    const { groupSeats } = await import('@/lib/groups/capacity')
    const entries = await prisma.waitingListEntry.findMany({ where: { classSectionId: groupId, status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER, select: { id: true, studentId: true, createdAt: true, priority: true, missedOffers: true, offeredAt: true, offerUntil: true } })
    if (!entries.length) return { offered: 0 }
    const seats = await groupSeats(groupId)
    if (seats.full) return { offered: 0 }
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { className: true, sectionName: true, campusId: true, levelId: true, status: true, cancelledAt: true } })
    if (!g || g.status !== 'ACTIVE' || g.cancelledAt) return { offered: 0 }
    const now = new Date()
    const busy = await busyChildren(entries.map((e) => e.studentId), g.levelId)
    const ids = whoToOffer(entries.filter((e) => !busy.has(e.studentId)), seats.free, now)
    if (!ids.length) return { offered: 0 }
    const { registerSettings } = await import('@/lib/register/engine')
    const until = new Date(now.getTime() + (await registerSettings()).offerHours * H)
    // claim first (an entry with an open offer is never claimed twice), then make sure two runs at the same moment did not offer one seat twice
    const mine: string[] = []
    for (const id of ids) {
      const c = await prisma.waitingListEntry.updateMany({ where: { id, status: 'WAITING', OR: [{ offerUntil: null }, { offerUntil: { lte: now } }] }, data: { offeredAt: now, offerUntil: until } })
      if (c.count) mine.push(id)
    }
    const after = await groupSeats(groupId)
    const over = after.max == null ? 0 : Math.max(0, after.count - after.max)
    for (const id of mine.splice(Math.max(0, mine.length - over))) {
      await prisma.waitingListEntry.updateMany({ where: { id, offeredAt: now }, data: { offeredAt: entries.find((e) => e.id === id)?.offeredAt ?? null, offerUntil: null } })
    }
    const offered = entries.filter((e) => mine.includes(e.id))
    await logWaiting(offered.map((e) => ({ entryId: e.id, studentId: e.studentId, kind: 'OFFER' as const, detail: { groupId, until: until.toISOString() } })))
    await tellOffered(offered, g, until)
    return { offered: mine.length }
  } catch (e) {
    console.error('[SEAT_OFFER]', groupId, e)
    return { offered: 0 }
  }
}

async function tellOffered(entries: { id: string; studentId: string }[], g: { className: string; sectionName: string | null; campusId: string }, until: Date) {
  const { notifyFamilies, notifyGuardian } = await import('@/lib/notifications/events')
  const bookings = new Map((await prisma.courseBooking.findMany({ where: { waitingEntryId: { in: entries.map((e) => e.id) }, status: 'WAITING' }, select: { id: true, guardianId: true, waitingEntryId: true } })).map((b) => [b.waitingEntryId!, b]))
  const group = labelOf(g), link = `${siteUrl()}/dashboard/parent-home`
  for (const e of entries) {
    const b = bookings.get(e.id)
    if (b) {
      await notifyGuardian(b.guardianId, 'SEAT_OFFER', {
        title: `A seat is free for you in ${group}`, message: `It waits for you until ${at(until, false)}. Answer on your home page: ${link}`,
        titleAr: `فضي مكان ليك في ${group}`, messageAr: `المكان مستنيك لحد ${at(until, true)}. رد من صفحتك الرئيسية: ${link}`, relatedId: b.id,
      })
      continue
    }
    const told = await notifyFamilies([e.studentId], 'SEAT_OFFER', (s) => ({
      title: `A seat for ${s.firstName} in ${group}`, message: `It is kept for you until ${at(until, false)}. Answer on your home page: ${link}`,
      titleAr: `فيه مكان لـ ${s.firstName} في ${group}`, messageAr: `محجوز ليك لحد ${at(until, true)}. رد من صفحتك الرئيسية: ${link}`, relatedId: e.id,
    }))
    if (told) continue
    const s = await prisma.student.findUnique({ where: { id: e.studentId }, select: { firstName: true, lastName: true } })
    const name = `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim()
    await tellDesk(g.campusId, e.id, {
      title: `Call the family of ${name}: a seat is kept for him`, message: `${group}, until ${at(until, false)}. The family has no account: write the answer on the waiting list.`,
      titleAr: `كلّم عيلة ${name}: فيه مكان محجوز`, messageAr: `${group}، لحد ${at(until, true)}. العيلة مالهاش حساب: سجّل الرد من قايمة الانتظار.`,
    })
  }
}

/** Offers past their time: the child keeps his place, the seat goes to the next one in line. */
export async function expireOffers(now = new Date()) {
  const rows = await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', offerUntil: { lte: now } }, select: { id: true, studentId: true, classSectionId: true, campusId: true, missedOffers: true, student: { select: { firstName: true, lastName: true } } }, take: 200 })
  const missed: typeof rows = []
  for (const e of rows) {
    const c = await prisma.waitingListEntry.updateMany({ where: { id: e.id, status: 'WAITING', offerUntil: { lte: now } }, data: { offerUntil: null, missedOffers: { increment: 1 } } })
    if (c.count) missed.push(e)
  }
  if (!missed.length) return { ended: 0, offered: 0 }
  await logWaiting(missed.map((e) => ({ entryId: e.id, studentId: e.studentId, kind: 'MISS' as const, detail: { groupId: e.classSectionId } })))
  for (const e of missed.filter((x) => x.missedOffers + 1 >= MAX_MISSED)) {
    const name = `${e.student.firstName} ${e.student.lastName}`.trim()
    await tellDesk(e.campusId, e.id, {
      title: `Call the family of ${name}`, message: `${MAX_MISSED} seats were offered and nobody answered. No seat is offered again before the call.`,
      titleAr: `كلّم عيلة ${name}`, messageAr: `اتعرض عليهم مكان مرتين ومحدش رد. مش هيتعرض عليهم تاني قبل المكالمة.`,
    })
  }
  let offered = 0
  for (const groupId of new Set(missed.map((e) => e.classSectionId).filter(Boolean) as string[])) offered += (await offerFreedSeats(groupId)).offered
  return { ended: missed.length, offered }
}

/** Daily: groups with a free seat and children still waiting for it (their turn came again). */
export async function offerFreeSeats() {
  const groups = await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', classSectionId: { not: null }, offerUntil: null }, distinct: ['classSectionId'], select: { classSectionId: true }, take: 200 })
  let offered = 0
  for (const g of groups) offered += (await offerFreedSeats(g.classSectionId!)).offered
  return offered
}

/** The seats kept for these children now (parent home: one card with the offers of groups that are being completed). */
export async function openSeatOffers(studentIds: string[]) {
  if (!studentIds.length) return []
  const rows = await prisma.waitingListEntry.findMany({ where: { studentId: { in: studentIds }, status: 'WAITING', classSectionId: { not: null }, offerUntil: { gt: new Date() } }, orderBy: { offerUntil: 'asc' }, select: { id: true, studentId: true, classSectionId: true, offerUntil: true } })
  return rows.map((r) => ({ id: `w:${r.id}`, studentId: r.studentId, groupId: r.classSectionId!, offerUntil: r.offerUntil! }))
}

/** «Take the seat» / «leave it». students = the children this person answers for (null = the desk, its places checked before). */
export async function answerSeat(i: { entryId: string; take: boolean; userId: string; students: string[] | null }): Promise<{ joined: boolean }> {
  const e = await prisma.waitingListEntry.findUnique({ where: { id: i.entryId }, select: { id: true, studentId: true, classSectionId: true, status: true, offerUntil: true } })
  if (!e || (i.students && !i.students.includes(e.studentId))) throw new WaitingError('NOT_FOUND', 'Offer not found · العرض مش موجود', 404)
  const groupId = e.classSectionId
  if (!groupId || e.status !== 'WAITING' || !e.offerUntil || e.offerUntil <= new Date()) throw ended()
  if (!i.take) {
    // he said no to this seat only: his place in line stays, and it is not a missed offer
    const c = await prisma.waitingListEntry.updateMany({ where: { id: e.id, status: 'WAITING', offerUntil: { gt: new Date() } }, data: { offerUntil: null, missedOffers: 0 } })
    if (!c.count) throw ended()
    await logWaiting([{ entryId: e.id, studentId: e.studentId, kind: 'REFUSE', detail: { groupId }, userId: i.userId }])
    await offerFreedSeats(groupId)
    return { joined: false }
  }
  // it came from a booking: the booking goes on (invoice, time to pay, code)
  const b = await prisma.courseBooking.findFirst({ where: { waitingEntryId: e.id, status: 'WAITING' }, select: { id: true, guardianId: true } })
  if (b) {
    const { takeQueueOffer, BookingError } = await import('@/lib/bookings/engine')
    try { await takeQueueOffer(b.guardianId, b.id, i.userId) } catch (err) {
      if (err instanceof BookingError) throw new WaitingError(err.code, err.message, err.status)
      throw err
    }
    return { joined: true }
  }
  const { withSeatLock } = await import('@/lib/groups/capacity')
  await withSeatLock(groupId, async () => {
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { status: true, cancelledAt: true } })
    if (g?.status !== 'ACTIVE' || g.cancelledAt) throw ended()
    if (!(await placeEntry(e.id, groupId, i.userId, { offered: true }))) throw ended()
    try {
      await (await import('@/lib/groups/gathering')).seatStudent(e.studentId, groupId)
    } catch (err) {
      // no seat after all: he is back in line, with his offer
      await prisma.waitingListEntry.updateMany({ where: { id: e.id, status: 'PLACED' }, data: { status: 'WAITING', placedClassSectionId: null, placedAt: null, offerUntil: e.offerUntil } })
      throw err
    }
  })
  await (await import('@/lib/groups/generate-invoices')).generateMissingCycleInvoices(groupId, i.userId, e.studentId)
  await (await import('@/lib/groups/entry')).holdUntilPaid(e.studentId, groupId).catch((err) => console.error('[SEAT_OFFER] hold until paid', err))
  await (await import('@/lib/groups/start')).checkReady(groupId)
  return { joined: true }
}
