/**
 * Waiting list — «open a group from the queue» and «offer the free seats» (docs/design-waiting-list.md, batch 2 piece 3).
 * The desk reads the plan (time, room, instructor, names) and decides; nothing opens by itself. The group is made by the
 * same API handlers the Groups screen uses, so every rule of a group applies. A child gets an OFFER, never a forced seat:
 * the family says yes on its home page (or on the phone), and only then there is an invoice.
 */
import { prisma } from '@/lib/prisma'
import { callRoute } from '@/lib/api/call-route'
import { cairoToday } from '@/lib/dates/cairo'
import type { Who } from '@/lib/places/server'
import { checkTeacherForGroup } from '@/lib/teachers/availability'
import { logWaiting } from './engine'
import { busyChildren, keepSeats, WaitingError } from './offers'
import { pollView } from './polls'
import { stillOpen } from './queues-rules'
import { TURN_ORDER } from './rules'
import { queueOf, suggestTimes, timesOf, waitingIn, type Queue } from './times'
import { nextSection, sameTimes, type InviteInput, type OpenInput, type TimeSlot } from './times-rules'

/** What the desk sees before it opens a group. `slots` = a time it typed itself. */
export async function openPlan(user: Who, key: string, i: { slots?: TimeSlot[] | null; seesMoney: boolean }) {
  const q = await queueOf(user, key)
  const t = await timesOf(q)
  const className = `${t.level.subject.name} — ${t.level.name}`.slice(0, 50)
  const today = cairoToday()
  const [poll, last, names, period, levelRow] = await Promise.all([
    pollView(q),
    prisma.classSection.findFirst({ where: { levelId: q.levelId, maxStudents: { not: null } }, orderBy: { createdAt: 'desc' }, select: { maxStudents: true } }),
    prisma.classSection.findMany({ where: { campusId: q.campusId, className }, select: { sectionName: true } }),
    prisma.schedulePeriod.findFirst({ where: { status: 'ACTIVE', toDate: { gte: today }, OR: [{ campusId: null }, { campusId: q.campusId }] }, orderBy: { fromDate: 'asc' }, select: { name: true, fromDate: true, toDate: true } }),
    i.seesMoney ? prisma.level.findUnique({ where: { id: q.levelId } }) : null,
  ])
  const usual = last?.maxStudents && last.maxStudents > 1 ? last.maxStudents : 8
  const max = t.biggestRoom ? Math.min(usual, t.biggestRoom) : usual
  const option = (slots: TimeSlot[], more: { id?: string; confirmed?: number; fits?: number } = {}) => ({ ...t.check(slots, max), id: more.id ?? null, confirmed: more.confirmed ?? null, fits: more.fits ?? null })
  const options = i.slots ? [option(i.slots)]
    : poll ? [...poll.options].sort((a, b) => poll.counts[b.id] - poll.counts[a.id]).map((o) => option(o.slots, { id: o.id, confirmed: poll.counts[o.id] }))
      : (await suggestTimes(user, key)).best.map((b) => option(b.slots, { fits: b.fits }))
  const price = levelRow ? await (await import('@/lib/pricing/group-price')).cyclePrice(levelRow, q.campusId) : null
  return { className, sectionName: nextSection(names.map((n) => n.sectionName)), max, options, qualified: t.qualified, rooms: t.rooms, period, price }
}
export type OpenPlan = Awaited<ReturnType<typeof openPlan>>

/** Keeps a seat for the children the desk chose, in its order; who is already busy (an open offer, in a group) is left out. */
async function invite(q: Queue & { also?: string | null }, group: { id: string; className: string; sectionName: string; campusId: string; levelId: string | null }, i: InviteInput, userId: string) {
  const rows = await prisma.waitingListEntry.findMany({ where: { levelId: q.levelId, subjectId: q.subjectId, campusId: { in: [q.campusId, ...(q.also ? [q.also] : [])] }, status: 'WAITING', student: { isActive: true }, studentId: { in: [...i.invite, ...(i.skipped?.ids ?? [])] } }, orderBy: TURN_ORDER, select: { id: true, studentId: true, classSectionId: true, offeredAt: true } })
  // a child may wait for a full group and for the level: the offer goes on the level row
  const rowOf = (studentId: string) => rows.find((r) => r.studentId === studentId && !r.classSectionId) ?? rows.find((r) => r.studentId === studentId)
  const some = (ids: string[]) => [...new Set(ids)].map(rowOf).filter((r): r is NonNullable<typeof r> => !!r)
  const busy = await busyChildren(i.invite, q.levelId)
  const chosen = some(i.invite).filter((r) => !busy.has(r.studentId))
  const offered = await keepSeats(chosen, group, userId)
  if (i.skipped?.ids.length) await logWaiting(some(i.skipped.ids).map((r) => ({ entryId: r.id, studentId: r.studentId, kind: 'SKIP' as const, detail: { groupId: group.id, note: i.skipped!.reason }, userId })))
  return { offered, left: i.invite.length - offered }
}

/** The other branch whose queue was asked with this one (its children who said yes may be invited). */
const askedToo = async (q: Queue) => (await prisma.waitingPoll.findFirst({ where: { ...q, status: 'OPEN' }, orderBy: { createdAt: 'desc' }, select: { fromCampusId: true } }))?.fromCampusId ?? null

/** «Offer the seat»: an open group of this queue that still has room. */
export async function offerSeats(user: Who, i: InviteInput & { key: string; groupId: string }) {
  const q = await queueOf(user, i.key)
  const g = await prisma.classSection.findFirst({ where: { id: i.groupId, campusId: q.campusId, levelId: q.levelId, kind: 'GROUP', status: 'ACTIVE', isActive: true, cancelledAt: null }, select: { id: true, className: true, sectionName: true, campusId: true, levelId: true, currentCycleNumber: true, startDate: true } })
  if (!g || !stillOpen({ cycle: g.currentCycleNumber, startDate: g.startDate }, new Date())) throw new WaitingError('NOT_FOUND', 'This group takes no new children · الجروب ده مابقاش بياخد أطفال جداد', 404)
  return { groupId: g.id, ...(await invite({ ...q, also: await askedToo(q) }, g, i, user.id)) }
}

/** The group, its times, its instructor, then the offers. Nothing is left half made when the time is refused. */
export async function openGroup(user: Who, i: OpenInput, ctx: { origin: string; cookie: string }) {
  const q = await queueOf(user, i.key)
  const also = await askedToo(q)
  const plan = (await timesOf(q)).check(i.slots, i.maxStudents)
  if (plan.block) throw new WaitingError('ROOM_PROBLEM', `No free room at this time${plan.block.with ? ` (${plan.block.with})` : ''} · مفيش قاعة فاضية في الميعاد ده${plan.block.with ? ` (${plan.block.with})` : ''}`)
  if (i.teacherId && !plan.teachers.some((t) => t.id === i.teacherId)) {
    const why = await checkTeacherForGroup(i.teacherId, { id: '__new__', className: i.className, sectionName: i.sectionName, campusId: q.campusId, scheduleSlots: plan.slots })
    throw new WaitingError('TEACHER_PROBLEM', why ?? 'This instructor is not qualified for this level here · المدرب ده مش مؤهل للمستوى ده في المكان ده')
  }
  const call = (h: unknown, path: string, method: string, body: unknown, id?: string) => callRoute(h as Parameters<typeof callRoute>[0], ctx.origin, ctx.cookie, path, method, body, id ? { id } : {})
  const groups = await import('@/app/api/groups/route')
  const made = await call(groups.POST, '/api/groups', 'POST', { campusId: q.campusId, levelId: q.levelId, className: i.className, sectionName: i.sectionName, maxStudents: i.maxStudents })
  if (!made.ok) throw new WaitingError(made.code ?? 'GROUP', made.message, made.status)
  const groupId = String(made.data!.id)

  // the queue answers these families: «a group at your time» is not sent to them on top of the offer
  const ids = await waitingIn(q, also)
  const wishes = await prisma.scheduleWish.findMany({ where: { levelId: q.levelId, status: 'OPEN', personKey: { in: ids.map((x) => `s:${x}`) } }, select: { id: true, personKey: true } })
  await prisma.scheduleWish.updateMany({ where: { id: { in: wishes.map((w) => w.id) }, status: 'OPEN' }, data: { status: 'MATCHED', matchedGroupId: groupId, matchedAt: new Date() } })
  const reopen = (list: typeof wishes) => prisma.scheduleWish.updateMany({ where: { id: { in: list.map((w) => w.id) }, matchedGroupId: groupId }, data: { status: 'OPEN', matchedGroupId: null, matchedAt: null } })

  const timed = await call((await import('@/app/api/groups/[id]/route')).PATCH, `/api/groups/${groupId}`, 'PATCH', { scheduleSlots: plan.slots }, groupId)
  if (!timed.ok) {
    await reopen(wishes)
    await prisma.classSection.delete({ where: { id: groupId } })
    throw new WaitingError(timed.code ?? 'TIME', timed.message, timed.status)
  }
  const teacher = i.teacherId ? await call((await import('@/app/api/groups/[id]/instructor/route')).POST, `/api/groups/${groupId}/instructor`, 'POST', { teacherId: i.teacherId }, groupId) : null

  // the question is answered: this group is its result
  const poll = await prisma.waitingPoll.findFirst({ where: { ...q, status: 'OPEN' }, orderBy: { createdAt: 'desc' } })
  if (poll && (poll.options as unknown as { slots: TimeSlot[] }[]).some((o) => sameTimes(o.slots, plan.slots))) await prisma.waitingPoll.updateMany({ where: { id: poll.id, status: 'OPEN' }, data: { status: 'USED', groupId, closedAt: new Date() } })

  const r = await invite({ ...q, also }, { id: groupId, className: i.className, sectionName: i.sectionName, campusId: q.campusId, levelId: q.levelId }, i, user.id)
  await reopen(wishes.filter((w) => !i.invite.includes(w.personKey.slice(2))))
  return { groupId, ...r, /** the group is open; only its instructor could not be set */ teacherProblem: teacher && !teacher.ok ? teacher.message : null }
}
