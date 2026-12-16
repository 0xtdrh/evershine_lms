/**
 * The family's side of the waiting list (docs/design-waiting-list.md, batch 3): the child's place in line (the same number the
 * desk sees, no other name), the times that suit, what he can do until then, a link for a friend, and «we do not wait any more».
 * Rules: family-rules.ts. The times are ScheduleWish, the same table the registration writes, so the desk's best times use them.
 */
import { prisma } from '@/lib/prisma'
import { ALL_PLACES } from '@/lib/places/rules'
import { cityOf } from '@/lib/places/egypt'
import { cleanSlots } from '@/lib/groups/schedule-calendar'
import { listingForLevel } from '@/lib/bookings/links'
import { busyChildren, keepSeats, tellDesk, WaitingError } from './offers'
import { leaveQueue, logWaiting } from './engine'
import { openGroups, queues, waitingSettings } from './queues'
import { queueKey } from './queues-rules'
import { TURN_ORDER, type LeaveReason } from './rules'
import { wantedTimes } from './times'
import { invitedTo } from './workshop'
import type { FamilyTimes } from './family-rules'

const notFound = () => new WaitingError('NOT_FOUND', 'Not in the waiting list any more · مابقاش في قايمة الانتظار', 404)

/** Another branch of the same city (or online) with a seat and nobody waiting there before him, and the recorded course. */
async function meanwhile(w: { id: string; studentId: string; campusId: string; levelId: string; city: string }) {
  const [places, recorded, has, asked] = await Promise.all([
    prisma.campus.findMany({ where: { isActive: true, kind: { in: ['MAIN', 'ONLINE'] }, partnerId: null, id: { not: w.campusId } }, select: { id: true, name: true, kind: true, city: true } }),
    prisma.recordedCourse.findFirst({ where: { levelId: w.levelId, isActive: true }, select: { id: true } }),
    prisma.studentEnrollment.count({ where: { studentId: w.studentId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] }, classSection: { kind: 'RECORDED', levelId: w.levelId } } }),
    prisma.waitingEvent.count({ where: { entryId: w.id, kind: 'ASK' } }),
  ])
  const near = places.filter((p) => p.kind === 'ONLINE' || (cityOf(p.city) ? p.city : w.city) === w.city)
  const queued = new Set((await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', levelId: w.levelId, campusId: { in: near.map((p) => p.id) } }, distinct: ['campusId'], select: { campusId: true } })).map((e) => e.campusId))
  const groups = (await openGroups([w.levelId], near.filter((p) => !queued.has(p.id)).map((p) => p.id))).filter((g) => g.joinable && (g.free === null || g.free > 0)).slice(0, 2)
  return {
    groups: groups.map((g) => ({ id: g.id, branch: places.find((p) => p.id === g.campusId)!.name, slots: cleanSlots(g.scheduleSlots) })),
    recorded: !recorded || has ? null : asked ? 'ASKED' as const : 'OPEN' as const,
  }
}

/** Every wait of these children, one per queue. `guardianId` = who shares the link with a friend. */
export async function familyWaits(studentIds: string[], guardianId: string | null) {
  if (!studentIds.length) return []
  const rows = await prisma.waitingListEntry.findMany({
    where: { studentId: { in: studentIds }, status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER,
    select: {
      id: true, studentId: true, campusId: true, subjectId: true, levelId: true, offerUntil: true, student: { select: { firstName: true, gender: true } },
      campus: { select: { name: true, kind: true, partnerId: true, city: true } }, subject: { select: { name: true, trackId: true } }, level: { select: { name: true } },
    },
  })
  if (!rows.length) return []
  const now = new Date()
  const { shareableReferralCode } = await import('@/lib/referrals/engine')
  const [settings, refCode, workshops] = await Promise.all([waitingSettings(), guardianId ? shareableReferralCode(guardianId) : null, invitedTo([...new Set(rows.map((r) => r.studentId))])])
  const cards = new Map((await Promise.all([...new Set(rows.map((r) => r.subjectId))].map((s) => queues(ALL_PLACES, s)))).flat().map((q) => [q.key, q]))
  const out = []
  const seen = new Set<string>()
  for (const r of rows) {
    const key = queueKey(r.campusId, r.subjectId, r.levelId)
    if (seen.has(`${key}|${r.studentId}`)) continue
    seen.add(`${key}|${r.studentId}`)
    const mine = rows.filter((x) => x.studentId === r.studentId && queueKey(x.campusId, x.subjectId, x.levelId) === key)
    const line = await prisma.waitingListEntry.findMany({ where: { campusId: r.campusId, subjectId: r.subjectId, levelId: r.levelId, status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER, select: { studentId: true } })
    const own = r.campus.kind === 'MAIN' && !r.campus.partnerId
    const slug = own && r.levelId ? await listingForLevel({ subjectId: r.subjectId, trackId: r.subject.trackId }) : null
    const q = cards.get(key)
    out.push({
      // S1000: brothers and sisters in the same line share one card on the parent home
      queue: key,
      entryId: r.id, studentId: r.studentId, child: r.student.firstName, girl: r.student.gender === 'FEMALE', course: r.subject.name, level: r.level?.name ?? null, branch: r.campus.name,
      turn: [...new Set(line.map((l) => l.studentId))].indexOf(r.studentId) + 1,
      /** how many the group has now, of how many it needs; null = the level is not decided, or a group is open already */
      gathered: q && (q.state === 'FILLING' || q.state === 'READY') ? { count: q.waiting, needed: q.needed } : null,
      offered: mine.some((x) => x.offerUntil && x.offerUntil > now),
      times: r.levelId ? (await wantedTimes(r.levelId, [r.studentId])).map(({ days, band }) => ({ days, band }))[0] ?? null : null,
      meanwhile: own && r.levelId ? await meanwhile({ ...r, levelId: r.levelId, city: cityOf(r.campus.city) ? r.campus.city! : settings.city }) : { groups: [], recorded: null },
      workshop: workshops.find((x) => x.studentId === r.studentId && x.campusId === r.campusId && x.levelId === r.levelId) ?? null,
      friend: slug ? { path: `/register?course=${encodeURIComponent(slug)}${refCode ? `&ref=${encodeURIComponent(refCode)}` : ''}`, code: refCode } : null,
    })
  }
  return out
}
export type FamilyWait = Awaited<ReturnType<typeof familyWaits>>[number]

const cityFor = async (campusId: string) => { const c = await prisma.campus.findUnique({ where: { id: campusId }, select: { city: true, kind: true, partnerId: true } }); return c?.kind === 'MAIN' && !c.partnerId ? (cityOf(c.city) ? c.city! : (await waitingSettings()).city) : null }

export const entryOf = async (entryId: string, students: string[]) => {
  const e = await prisma.waitingListEntry.findUnique({ where: { id: entryId }, select: { id: true, studentId: true, campusId: true, subjectId: true, levelId: true, status: true, subject: { select: { trackId: true } }, student: { select: { firstName: true } } } })
  if (!e || e.status !== 'WAITING' || !students.includes(e.studentId)) throw notFound()
  return e
}

/** The times that suit him: one wish per child + level, whoever of the parents wrote the last one. The daily job tells him when a group at that time has a seat. */
export async function saveWaitTimes(i: { entryId: string; times: FamilyTimes; userId: string; students: string[] }) {
  const e = await entryOf(i.entryId, i.students)
  if (!e.levelId) throw new WaitingError('NO_LEVEL', 'The level is not decided yet · المستوى لسه ماتحددش')
  const personKey = `s:${e.studentId}`
  const data = { campusId: e.campusId, days: [...new Set(i.times.days)].sort(), band: i.times.band, status: 'OPEN', matchedGroupId: null, matchedAt: null }
  const old = await prisma.scheduleWish.findFirst({ where: { personKey, levelId: e.levelId, status: { in: ['OPEN', 'MATCHED'] } }, orderBy: { createdAt: 'desc' }, select: { id: true } })
  if (old) await prisma.scheduleWish.update({ where: { id: old.id }, data })
  else {
    const guardian = await prisma.guardian.findUnique({ where: { userId: i.userId }, select: { id: true } })
    if (!guardian) throw notFound()
    await prisma.scheduleWish.create({ data: { ...data, guardianId: guardian.id, personKey, levelId: e.levelId, childName: e.student.firstName.slice(0, 80), courseSlug: (await listingForLevel({ subjectId: e.subjectId, trackId: e.subject.trackId })) ?? '' } })
  }
  return { saved: true }
}

/** «This time does not suit», with the times that do: the seat may come from the queue (w:<entry>) or from a group that is being completed. */
export async function timesAfterNo(i: { offerId: string; times: FamilyTimes; userId: string; students: string[] }) {
  let entryId: string | undefined = i.offerId.startsWith('w:') ? i.offerId.slice(2) : undefined
  if (!entryId) {
    const o = await prisma.gatherOffer.findUnique({ where: { id: i.offerId }, select: { studentId: true, groupId: true } })
    const g = o && (await prisma.classSection.findUnique({ where: { id: o.groupId }, select: { levelId: true } }))
    entryId = o && g?.levelId ? (await prisma.waitingListEntry.findFirst({ where: { studentId: o.studentId, levelId: g.levelId, status: 'WAITING' }, orderBy: TURN_ORDER, select: { id: true } }))?.id : undefined
  }
  return entryId ? saveWaitTimes({ ...i, entryId }) : { saved: false }
}

/** «A seat in another branch»: it is kept for him like any offer, and the family answers it in «needs your answer». His place in line stays. */
export async function takeElsewhere(i: { entryId: string; groupId: string; userId: string; students: string[] }) {
  const e = await entryOf(i.entryId, i.students)
  const city = await cityFor(e.campusId)
  const gone = () => new WaitingError('NO_SEAT', 'This seat has just been taken · المكان ده اتاخد حالًا')
  if (!e.levelId || !city || (await busyChildren([e.studentId], e.levelId)).size) throw gone()
  if (!(await meanwhile({ ...e, levelId: e.levelId, city })).groups.some((g) => g.id === i.groupId)) throw gone()
  const g = await prisma.classSection.findUniqueOrThrow({ where: { id: i.groupId }, select: { id: true, className: true, sectionName: true, campusId: true } })
  if (!(await keepSeats([{ id: e.id, studentId: e.studentId, offeredAt: null }], g, i.userId))) throw gone()
  return { kept: true }
}

/** «We start with the recorded course»: the desk is told once and calls the family; he keeps waiting. */
export async function askRecorded(i: { entryId: string; userId: string; students: string[] }) {
  const e = await entryOf(i.entryId, i.students)
  const city = await cityFor(e.campusId)
  const now = e.levelId && city ? (await meanwhile({ ...e, levelId: e.levelId, city })).recorded : null
  if (!now) throw new WaitingError('NO_RECORDED', 'No recorded course for this level · مفيش كورس مسجّل للمستوى ده')
  if (now === 'ASKED') return { asked: true }
  await logWaiting([{ entryId: e.id, studentId: e.studentId, kind: 'ASK', detail: { recorded: true }, userId: i.userId }])
  await tellDesk(e.campusId, e.id, {
    title: `${e.student.firstName}: the family wants the recorded course while waiting`, message: 'Call them with the details. The place in line stays the same.',
    titleAr: `${e.student.firstName}: العيلة عايزة تبدأ بالكورس المسجّل لحد ما ييجي الدور`, messageAr: 'كلّموهم بالتفاصيل. دوره في القايمة زي ما هو.',
  })
  return { asked: true }
}

/** «We do not wait any more»: every row of this queue closes with the reason, with the booking it came from; a kept seat goes to the next family. */
export async function leaveWait(i: { entryId: string; reason: LeaveReason; userId: string; students: string[] }) {
  const e = await entryOf(i.entryId, i.students)
  return leaveLevel({ studentId: e.studentId, campusId: e.campusId, subjectId: e.subjectId, levelId: e.levelId }, i.reason, i.userId)
}

export async function leaveLevel(where: { studentId: string; campusId?: string; subjectId?: string; levelId: string | null }, reason: LeaveReason, userId: string) {
  const ids = (await prisma.waitingListEntry.findMany({ where: { ...where, status: 'WAITING' }, select: { id: true } })).map((x) => x.id)
  const left = await leaveQueue({ id: { in: ids } }, reason, userId)
  await (await import('@/lib/bookings/engine')).closeWaitingBookings(ids)
  return { left }
}
