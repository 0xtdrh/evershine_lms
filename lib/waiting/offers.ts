/**
 * Waiting list — seats offered to the queue of a full group (registration د6 S421, moved here 14/12). Pure rules: ./rules.ts.
 * - offerFreedSeats: the free seats of one group go to the next children in line; the seat is kept for them for N hours.
 * - expireOffers: no answer → the seat goes to the next family, the child keeps his place, two in a row = the desk calls.
 * - answerSeat: the family (parent home) or the desk on the phone takes the seat or leaves it.
 * One child has ONE open offer: the offers of a group that is being completed (GatherOffer) are looked at too, and
 * lib/groups/gathering.ts looks at these.
 */
import { prisma } from '@/lib/prisma'
import { cleanSlots } from '@/lib/groups/schedule-calendar'
import { logWaiting, placeEntry } from './engine'
import { MAX_MISSED, offerDeadline, offerGroup, TURN_ORDER, whoToOffer } from './rules'
import { inviteFit, sameTimes, type PollOption } from './times-rules'

const labelOf = (g: { className: string; sectionName: string | null } | null | undefined) => (g ? [g.className, g.sectionName].filter(Boolean).join(' ') : '')

export class WaitingError extends Error {
  constructor(public code: string, message: string, public status = 409) { super(message) }
}
const ended = () => new WaitingError('NO_OFFER', 'This seat offer has ended · عرض المكان ده خلص')

/** Of these children, who cannot be offered a seat of this level now: an open offer somewhere, or already in a group of the level (a recorded course is not a group). */
export async function busyChildren(studentIds: string[], levelId: string | null): Promise<Set<string>> {
  if (!studentIds.length) return new Set()
  const now = new Date()
  const [gather, seats, inGroup] = await Promise.all([
    prisma.gatherOffer.findMany({ where: { studentId: { in: studentIds }, status: 'OFFERED', offerUntil: { gt: now } }, select: { studentId: true } }),
    prisma.waitingListEntry.findMany({ where: { studentId: { in: studentIds }, status: 'WAITING', offerUntil: { gt: now }, levelId }, select: { studentId: true } }),
    levelId ? prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] }, classSection: { levelId, status: 'ACTIVE', kind: 'GROUP' } }, select: { studentId: true } }) : [],
  ])
  return new Set([...gather, ...seats, ...inGroup].map((x) => x.studentId))
}

/** The desk that works on this queue. */
export async function tellDesk(campusId: string, entryId: string, t: { title: string; titleAr: string; message: string; messageAr: string }) {
  const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
  await notifyUsers(await usersWithPermission('waiting_list', 'update', campusId), 'WAITING_CALL', { ...t, relatedId: entryId })
}

type OfferRow = { id: string; studentId: string; offeredAt: Date | null }
type OfferGroupRow = { id: string; className: string; sectionName: string | null; campusId: string }

/** Keeps a seat for these children, in this order, as far as the seats go, and tells their families. Returns how many. */
export async function keepSeats(rows: OfferRow[], g: OfferGroupRow, userId: string | null = null): Promise<number> {
  const { groupSeats } = await import('@/lib/groups/capacity')
  const seats = await groupSeats(g.id)
  const now = new Date()
  const { registerSettings } = await import('@/lib/register/engine')
  const until = offerDeadline(now, (await registerSettings()).offerHours)
  // claim first (an entry with an open offer is never claimed twice), then make sure two runs at the same moment did not offer one seat twice
  const mine: string[] = []
  for (const { id } of rows.slice(0, seats.free ?? rows.length)) {
    const c = await prisma.waitingListEntry.updateMany({ where: { id, status: 'WAITING', OR: [{ offerUntil: null }, { offerUntil: { lte: now } }] }, data: { offeredAt: now, offerUntil: until, offerGroupId: g.id } })
    if (c.count) mine.push(id)
  }
  const after = await groupSeats(g.id)
  const over = after.max == null ? 0 : Math.max(0, after.count - after.max)
  for (const id of mine.splice(Math.max(0, mine.length - over))) {
    await prisma.waitingListEntry.updateMany({ where: { id, offeredAt: now }, data: { offeredAt: rows.find((e) => e.id === id)?.offeredAt ?? null, offerUntil: null } })
  }
  const offered = rows.filter((e) => mine.includes(e.id))
  await logWaiting(offered.map((e) => ({ entryId: e.id, studentId: e.studentId, kind: 'OFFER' as const, detail: { groupId: g.id, until: until.toISOString() }, userId })))
  await tellOffered(offered, g, until)
  return offered.length
}

const QUEUE_SELECT = { id: true, studentId: true, createdAt: true, priority: true, missedOffers: true, offeredAt: true, offerUntil: true } as const

/**
 * The level's queue for a seat of this group, who confirmed its time first. Left out: a time that does not suit him, a «no» to
 * this group before, and a child the desk took off its list.
 */
async function levelLine(g: OfferGroupRow & { levelId: string | null; scheduleSlots: unknown }) {
  if (!g.levelId) return []
  const poll = await prisma.waitingPoll.findFirst({ where: { groupId: g.id }, include: { answers: true } })
  // the branch that was asked too: only its children who said yes
  const guests = poll?.fromCampusId ? poll.answers.filter((a) => (a.picks as string[]).length).map((a) => a.studentId) : []
  const rows = await prisma.waitingListEntry.findMany({ where: { levelId: g.levelId, OR: [{ campusId: g.campusId }, ...(guests.length ? [{ campusId: poll!.fromCampusId!, studentId: { in: guests } }] : [])], classSectionId: null, status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER, select: QUEUE_SELECT })
  if (!rows.length) return []
  const { wantedTimes } = await import('./times')
  const slots = cleanSlots(g.scheduleSlots)
  const [log, wanted] = await Promise.all([
    prisma.waitingEvent.findMany({ where: { entryId: { in: rows.map((r) => r.id) }, kind: { in: ['SKIP', 'REFUSE'] } }, select: { entryId: true, detail: true } }),
    wantedTimes(g.levelId, rows.map((r) => r.studentId)),
  ])
  const said = new Set(log.filter((e) => (e.detail as { groupId?: string } | null)?.groupId === g.id).map((e) => e.entryId))
  const picked = ((poll?.options ?? []) as unknown as PollOption[]).find((o) => sameTimes(o.slots, slots))?.id ?? null
  const fit = (studentId: string) => inviteFit({ offered: false, times: wanted.find((w) => w.studentId === studentId) ?? null, answer: (poll?.answers.find((a) => a.studentId === studentId)?.picks as string[] | undefined) ?? null }, slots, picked)
  const free = rows.filter((r) => !said.has(r.id) && fit(r.studentId) !== 'NO')
  return [free.filter((r) => fit(r.studentId) === 'YES'), free.filter((r) => fit(r.studentId) !== 'YES')]
}

/** A seat is free in this group: offer it to the next children in line (never throws). `fromLevel` = also to the level's queue. */
export async function offerFreedSeats(groupId: string, o: { fromLevel?: boolean } = {}) {
  try {
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { id: true, className: true, sectionName: true, campusId: true, levelId: true, status: true, cancelledAt: true, scheduleSlots: true } })
    if (!g || g.status !== 'ACTIVE' || g.cancelledAt) return { offered: 0 }
    const own = await prisma.waitingListEntry.findMany({ where: { classSectionId: groupId, status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER, select: QUEUE_SELECT })
    const lines = [own, ...(o.fromLevel ? await levelLine(g) : [])].filter((l) => l.length)
    if (!lines.length) return { offered: 0 }
    const now = new Date()
    const busy = await busyChildren(lines.flat().map((e) => e.studentId), g.levelId)
    const next = lines.flatMap((l) => { const ids = whoToOffer(l.filter((e) => !busy.has(e.studentId)), null, now); return ids.map((id) => l.find((e) => e.id === id)!) })
    const seen = new Set<string>()
    return { offered: next.length ? await keepSeats(next.filter((e) => !seen.has(e.studentId) && seen.add(e.studentId)), g) : 0 }
  } catch (e) {
    console.error('[SEAT_OFFER]', groupId, e)
    return { offered: 0 }
  }
}

/** S2053: every seat offer leaves a line in the child's contact log + the family's customer file (CRM). Never throws. */
const TRACE = {
  OFFER: ['🎟️ A seat was offered', '🎟️ اتعرض مكان'],
  REFUSE: ['✖️ The family left the offered seat (keeps its place in line)', '✖️ العيلة سابت المكان المعروض (دورها في الطابور محفوظ)'],
  MISS: ['⌛ The seat offer passed with no answer', '⌛ عرض المكان عدّى من غير رد'],
  TAKEN: ['✅ The family took the offered seat', '✅ العيلة أخدت المكان المعروض'],
} as const
async function traceOffer(studentId: string, entryId: string, kind: keyof typeof TRACE, group: string, userId: string | null = null) {
  try {
    const [en, ar] = TRACE[kind]
    const summary = `${ar}${group ? ` — ${group}` : ''} · ${en}`
    const { logSystemContact } = await import('@/lib/contacts/contact-log')
    await logSystemContact({ studentId, channel: 'SYSTEM', reason: 'WAITING', summary, userId })
    await (await import('@/lib/crm/engine')).familyNote(studentId, summary, { type: 'WAITING', id: entryId }, userId)
  } catch (e) { console.error('[SEAT_OFFER_TRACE]', e) }
}
async function groupLabel(groupId: string | null | undefined) {
  if (!groupId) return ''
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { className: true, sectionName: true, campusId: true } }).catch(() => null)
  return g ? labelOf(g) : ''
}

/** This offer ended: the seat goes to the next child, from the same line the offer came from. */
export const offerNext = (e: { classSectionId: string | null; offerGroupId: string | null }) =>
  offerFreedSeats(offerGroup(e)!, { fromLevel: !!e.offerGroupId && e.offerGroupId !== e.classSectionId })

async function tellOffered(entries: { id: string; studentId: string }[], g: { className: string; sectionName: string | null; campusId: string }, until: Date) {
  const { notifyFamilies, notifyGuardian } = await import('@/lib/notifications/events')
  const { clock: at, familyLink, waitingText } = await import('./messages')
  const offer = await waitingText('WAIT_OFFER')
  const names = new Map((await prisma.student.findMany({ where: { id: { in: entries.map((e) => e.studentId) } }, select: { id: true, firstName: true, lastName: true } })).map((s) => [s.id, s]))
  const bookings = new Map((await prisma.courseBooking.findMany({ where: { waitingEntryId: { in: entries.map((e) => e.id) }, status: 'WAITING' }, select: { id: true, guardianId: true, waitingEntryId: true } })).map((b) => [b.waitingEntryId!, b]))
  const group = labelOf(g)
  const text = (firstName: string) => offer({ child: firstName, group, link: familyLink() }, { when: at(until, false) }, { when: at(until, true) })
  for (const e of entries) {
    await traceOffer(e.studentId, e.id, 'OFFER', group)
    const b = bookings.get(e.id)
    if (b) {
      await notifyGuardian(b.guardianId, 'SEAT_OFFER', { ...text(names.get(e.studentId)?.firstName ?? ''), relatedId: b.id })
      continue
    }
    const told = await notifyFamilies([e.studentId], 'SEAT_OFFER', (s) => ({ ...text(s.firstName), relatedId: e.id }))
    if (told) continue
    const s = names.get(e.studentId)
    const name = `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim()
    await tellDesk(g.campusId, e.id, {
      title: `Call the family of ${name}: a seat is kept for him`, message: `${group}, until ${at(until, false)}. The family has no account: write the answer on the waiting list.`,
      titleAr: `كلّم عيلة ${name}: فيه مكان محجوز`, messageAr: `${group}، لحد ${at(until, true)}. العيلة مالهاش حساب: سجّل الرد من قايمة الانتظار.`,
    })
  }
}

/** Offers past their time: the child keeps his place, the seat goes to the next one in line. */
export async function expireOffers(now = new Date()) {
  const rows = await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', offerUntil: { lte: now } }, select: { id: true, studentId: true, classSectionId: true, offerGroupId: true, campusId: true, missedOffers: true, student: { select: { firstName: true, lastName: true } } }, take: 200 })
  const missed: typeof rows = []
  for (const e of rows) {
    const c = await prisma.waitingListEntry.updateMany({ where: { id: e.id, status: 'WAITING', offerUntil: { lte: now } }, data: { offerUntil: null, missedOffers: { increment: 1 } } })
    if (c.count) missed.push(e)
  }
  if (!missed.length) return { ended: 0, offered: 0 }
  await logWaiting(missed.map((e) => ({ entryId: e.id, studentId: e.studentId, kind: 'MISS' as const, detail: { groupId: offerGroup(e) } })))
  for (const e of missed) await traceOffer(e.studentId, e.id, 'MISS', await groupLabel(offerGroup(e)))
  for (const e of missed.filter((x) => x.missedOffers + 1 >= MAX_MISSED)) {
    const name = `${e.student.firstName} ${e.student.lastName}`.trim()
    await tellDesk(e.campusId, e.id, {
      title: `Call the family of ${name}`, message: `${MAX_MISSED} seats were offered and nobody answered. No seat is offered again before the call.`,
      titleAr: `كلّم عيلة ${name}`, messageAr: `اتعرض عليهم مكان مرتين ومحدش رد. مش هيتعرض عليهم تاني قبل المكالمة.`,
    })
  }
  let offered = 0
  const groups = new Map(missed.filter((e) => offerGroup(e)).map((e) => [offerGroup(e)!, e]))
  for (const e of groups.values()) offered += (await offerNext(e)).offered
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
  const rows = await prisma.waitingListEntry.findMany({ where: { studentId: { in: studentIds }, status: 'WAITING', offerUntil: { gt: new Date() } }, orderBy: { offerUntil: 'asc' }, select: { id: true, studentId: true, classSectionId: true, offerGroupId: true, offerUntil: true } })
  return rows.filter((r) => offerGroup(r)).map((r) => ({ id: `w:${r.id}`, studentId: r.studentId, groupId: offerGroup(r)!, offerUntil: r.offerUntil! }))
}

const SIBLING = (e: { levelId: string | null; campusId: string }, groupId: string) => ({ status: 'WAITING' as const, levelId: e.levelId, campusId: e.campusId, student: { isActive: true }, OR: [{ classSectionId: null }, { classSectionId: groupId }] })

/** The other children of the family who wait in the same queue: the parents may give the seat to one of them (WQ19). */
export async function siblingsFor(entryId: string, students: string[]): Promise<{ studentId: string; child: string }[]> {
  const e = await prisma.waitingListEntry.findUnique({ where: { id: entryId }, select: { studentId: true, levelId: true, campusId: true, classSectionId: true, offerGroupId: true } })
  const groupId = e && offerGroup(e)
  const others = students.filter((s) => s !== e?.studentId)
  if (!e || !groupId || !others.length) return []
  const rows = await prisma.waitingListEntry.findMany({ where: { ...SIBLING(e, groupId), studentId: { in: others } }, distinct: ['studentId'], orderBy: TURN_ORDER, select: { studentId: true, student: { select: { firstName: true } } } })
  const busy = await busyChildren(rows.map((r) => r.studentId), e.levelId)
  return rows.filter((r) => !busy.has(r.studentId)).map((r) => ({ studentId: r.studentId, child: r.student.firstName }))
}

/** The seat kept for one child is given to his sibling, until the same hour; the first keeps his place in line. Returns the sibling's entry. */
export async function giveSeatTo(i: { entryId: string; studentId: string; userId: string; students: string[] }): Promise<string> {
  const e = await prisma.waitingListEntry.findUnique({ where: { id: i.entryId }, select: { id: true, studentId: true, levelId: true, campusId: true, classSectionId: true, offerGroupId: true, offerUntil: true } })
  if (!e || !i.students.includes(e.studentId)) throw new WaitingError('NOT_FOUND', 'Offer not found · العرض مش موجود', 404)
  const now = new Date(), groupId = offerGroup(e), until = e.offerUntil
  if (!groupId || !until || until <= now) throw ended()
  if (!(await siblingsFor(e.id, i.students)).some((s) => s.studentId === i.studentId)) throw new WaitingError('NOT_SIBLING', 'This child does not wait in the same queue · الطفل ده مش مستني في نفس الطابور')
  const to = (await prisma.waitingListEntry.findFirst({ where: { ...SIBLING(e, groupId), studentId: i.studentId }, orderBy: TURN_ORDER, select: { id: true } }))!
  await prisma.$transaction(async (tx) => {
    const a = await tx.waitingListEntry.updateMany({ where: { id: e.id, status: 'WAITING', offerUntil: until }, data: { offerUntil: null, missedOffers: 0 } })
    const b = await tx.waitingListEntry.updateMany({ where: { id: to.id, status: 'WAITING', OR: [{ offerUntil: null }, { offerUntil: { lte: now } }] }, data: { offeredAt: now, offerUntil: until, offerGroupId: groupId } })
    if (!a.count || !b.count) throw ended()
  })
  // no groupId in the first child's line: he is still asked when another seat of this group is free
  await logWaiting([{ entryId: e.id, studentId: e.studentId, kind: 'REFUSE', detail: { sibling: i.studentId }, userId: i.userId }, { entryId: to.id, studentId: i.studentId, kind: 'OFFER', detail: { groupId, sibling: e.studentId, until: until.toISOString() }, userId: i.userId }])
  return to.id
}

/** «Take the seat» / «leave it». students = the children this person answers for (null = the desk, its places checked before). */
export async function answerSeat(i: { entryId: string; take: boolean; userId: string; students: string[] | null }): Promise<{ joined: boolean }> {
  const e = await prisma.waitingListEntry.findUnique({ where: { id: i.entryId }, select: { id: true, studentId: true, classSectionId: true, offerGroupId: true, status: true, offerUntil: true } })
  if (!e || (i.students && !i.students.includes(e.studentId))) throw new WaitingError('NOT_FOUND', 'Offer not found · العرض مش موجود', 404)
  const groupId = offerGroup(e)
  if (!groupId || e.status !== 'WAITING' || !e.offerUntil || e.offerUntil <= new Date()) throw ended()
  if (!i.take) {
    // he said no to this seat only: his place in line stays, and it is not a missed offer
    const c = await prisma.waitingListEntry.updateMany({ where: { id: e.id, status: 'WAITING', offerUntil: { gt: new Date() } }, data: { offerUntil: null, missedOffers: 0 } })
    if (!c.count) throw ended()
    await logWaiting([{ entryId: e.id, studentId: e.studentId, kind: 'REFUSE', detail: { groupId }, userId: i.userId }])
    await traceOffer(e.studentId, e.id, 'REFUSE', await groupLabel(groupId), i.userId)
    await offerNext(e)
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
    await traceOffer(e.studentId, e.id, 'TAKEN', await groupLabel(groupId), i.userId)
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
  await traceOffer(e.studentId, e.id, 'TAKEN', await groupLabel(groupId), i.userId)
  return { joined: true }
}
