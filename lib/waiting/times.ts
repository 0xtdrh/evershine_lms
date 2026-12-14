/**
 * Waiting list — when can a new group of this queue meet? (docs/design-waiting-list.md, batch 2) — server. Pure rules:
 * times-rules.ts. One check for every screen that names a time: a free room that is big enough, and which qualified
 * instructors of the place are free. Used by «ready to start?» (polls.ts) and «open a group» (open.ts).
 */
import { prisma } from '@/lib/prisma'
import { allowsCampus, loadPlaces, teachersOfPlaceWhere, type Who } from '@/lib/places/server'
import { bookingsAt, getRoomsSettings } from '@/lib/rooms/engine'
import { dailyOverflow, roomClash } from '@/lib/rooms/rules'
import { teacherHours, teacherSlots, travelPairs } from '@/lib/teachers/availability'
import { teachProblem, type TeachSlot } from '@/lib/teachers/work-hours'
import { WaitingError } from './offers'
import { parseQueueKey } from './queues-rules'
import { allTimes, perWeek, rankTimes, type Candidate, type TimeSlot, type WantedTimes } from './times-rules'

/** The queue of this address, if it is in the person's places and has a level. */
export async function queueOf(user: Who, key: string) {
  const k = parseQueueKey(key)
  if (!k || !allowsCampus(await loadPlaces(user), k.campusId)) throw new WaitingError('NOT_FOUND', 'Queue not found · الطابور مش موجود', 404)
  if (!k.levelId) throw new WaitingError('NO_LEVEL', 'Decide the level first · حدّد المستوى الأول', 409)
  return { campusId: k.campusId, subjectId: k.subjectId, levelId: k.levelId }
}
export type Queue = Awaited<ReturnType<typeof queueOf>>

/** The children of a queue; `also` = the branch whose queue was asked together with it. */
export const waitingIn = async (q: Queue, also?: string | null) =>
  (await prisma.waitingListEntry.findMany({ where: { ...q, campusId: { in: [q.campusId, ...(also ? [also] : [])] }, status: 'WAITING', student: { isActive: true } }, distinct: ['studentId'], select: { studentId: true } })).map((e) => e.studentId)

/** The times the families of these children asked for (also the ones a group was already found for). */
export async function wantedTimes(levelId: string, studentIds: string[]): Promise<WantedTimes[]> {
  const rows = await prisma.scheduleWish.findMany({ where: { levelId, status: { in: ['OPEN', 'MATCHED'] }, personKey: { in: studentIds.map((i) => `s:${i}`) } }, orderBy: { createdAt: 'desc' }, select: { personKey: true, days: true, band: true } })
  const seen = new Set<string>()
  return rows.filter((w) => !seen.has(w.personKey) && seen.add(w.personKey)).map((w) => ({ studentId: w.personKey.slice(2), days: Array.isArray(w.days) ? (w.days as number[]) : [], band: w.band }))
}

/** The active instructors of the place who may teach this level. */
export async function qualifiedIn(q: Queue) {
  const level = await prisma.level.findUnique({ where: { id: q.levelId }, select: { subject: { select: { trackId: true } } } })
  const rows = await prisma.teacherQualifiedSubject.findMany({ where: { OR: [{ levelId: q.levelId }, { subjectId: q.subjectId }, ...(level?.subject.trackId ? [{ trackId: level.subject.trackId }] : [])] }, select: { teacherId: true } })
  return prisma.teacher.findMany({ where: { AND: [teachersOfPlaceWhere(q.campusId), { isActive: true, id: { in: [...new Set(rows.map((t) => t.teacherId))] } }] }, orderBy: { firstName: 'asc' }, select: { id: true, firstName: true, lastName: true } })
}

/** Everything about the place and the level read once, then `check` any time without the database. */
export async function timesOf(q: Queue) {
  const level = await prisma.level.findUnique({ where: { id: q.levelId }, select: { name: true, numberOfSessions: true, numberOfMonths: true, subject: { select: { name: true, trackId: true } } } })
  if (!level) throw new WaitingError('NOT_FOUND', 'Level not found · المستوى مش موجود', 404)
  const [campus, rooms, dayCounts, booked, settings, people, travel] = await Promise.all([
    prisma.campus.findUnique({ where: { id: q.campusId }, select: { roomMode: true } }),
    prisma.room.findMany({ where: { campusId: q.campusId, isActive: true }, orderBy: { capacity: 'asc' }, select: { id: true, name: true, capacity: true } }),
    prisma.roomDayCount.findMany({ where: { campusId: q.campusId }, select: { dayOfWeek: true, count: true } }),
    bookingsAt(q.campusId), getRoomsSettings(),
    qualifiedIn(q),
    travelPairs(),
  ])
  const teachers = await Promise.all(people.map(async (t) => ({ id: t.id, name: `${t.firstName} ${t.lastName}`.trim(), hours: await teacherHours(t.id), others: await teacherSlots(t.id) })))
  const counts = new Map(dayCounts.map((c) => [c.dayOfWeek, c.count]))
  const minutes = settings.sessionMinutes

  /** `size` = the children the room must take */
  const check = (times: { dayOfWeek: number; time: string }[], size: number): Candidate => {
    let block: Candidate['block'] = null
    const slots = times.map(({ dayOfWeek, time }): TimeSlot => {
      const s = { dayOfWeek, time }
      const booking = { groupId: '__new__', label: '', ...s }
      if (campus?.roomMode === 'DAILY') {
        if (dailyOverflow(booking, booked, counts, minutes)) block = { kind: 'ROOM', with: '' }
        return s
      }
      if (campus?.roomMode !== 'FIXED') return s
      const fit = rooms.filter((r) => r.capacity >= size)
      const room = fit.find((r) => !roomClash({ ...booking, roomId: r.id }, booked, minutes))
      if (room) return { ...s, roomId: room.id }
      block = { kind: 'ROOM', with: fit[0] ? roomClash({ ...booking, roomId: fit[0].id }, booked, minutes)?.label ?? '' : '' }
      return s
    })
    const mine = slots.map((s): TeachSlot => ({ groupId: '__new__', label: '', dayOfWeek: s.dayOfWeek, time: s.time, mode: 'BRANCH', campusId: q.campusId }))
    return { slots, block, teachers: teachers.filter((t) => !teachProblem(t.hours, mine, t.others, minutes, travel)).map((t) => ({ id: t.id, name: t.name })) }
  }
  return { level, perWeek: perWeek(level), check, qualified: teachers.length, rooms: Object.fromEntries(rooms.map((r) => [r.id, r.name])) as Record<string, string>, biggestRoom: campus?.roomMode === 'FIXED' ? Math.max(0, ...rooms.map((r) => r.capacity)) : null }
}

/** A room for the children who wait, as far as one group goes. */
const ONE_GROUP = 12

export async function suggestTimes(user: Who, key: string) {
  const q = await queueOf(user, key)
  const ids = await waitingIn(q)
  const [t, wanted] = await Promise.all([timesOf(q), wantedTimes(q.levelId, ids)])
  const r = rankTimes(allTimes(t.perWeek).map((s) => t.check(s, Math.min(ids.length, ONE_GROUP))), wanted)
  return { ...r, known: wanted.length, waiting: ids.length, qualified: t.qualified, rooms: t.rooms }
}
export type TimesSuggestion = Awaited<ReturnType<typeof suggestTimes>>
