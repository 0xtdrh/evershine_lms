/**
 * Is this instructor already in another session on one real date? The weekly check (./availability.ts) reads only the fixed weekly times:
 * it does not see a cover he accepted or a session moved to that day, so two covers at the same hour both went through (S2626).
 * A day after the group's current cycle counts too: the group goes on at its weekly times (S2631).
 * Cancelled sessions, holidays and sessions somebody else covers for him leave him free. Ask inside withInstructor().
 */
import { prisma } from '@/lib/prisma'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { getRoomsSettings } from '@/lib/rooms/engine'
import { overlapsBy } from '@/lib/rooms/rules'
import type { Mode } from '@/lib/delivery/modes'
import { travelMinutes } from '@/lib/groups/schedule-calendar'
import { teacherOnLeave } from '@/lib/leaves/engine'
import { travelPairs } from './availability'
import { AWAY, roadClash, roadText } from './road'
export { AWAY, busyText, isRoad } from './road'

const TAKES_TIME = ['SCHEDULED', 'NOT_STARTED', 'HELD']

/** How long each group's session is on that day: the length set for that one session (S2637), else the group's own (null = the default). */
async function lengthsOn(groupIds: string[], date: Date): Promise<Map<string, number | null>> {
  const [own, once] = await Promise.all([
    prisma.classSection.findMany({ where: { id: { in: groupIds } }, select: { id: true, sessionMinutes: true } }),
    prisma.oneToOneEvent.findMany({ where: { classSectionId: { in: groupIds }, kind: 'MINUTES', date }, select: { classSectionId: true, minutes: true } }),
  ])
  const day = new Map(once.map((e) => [e.classSectionId, e.minutes]))
  return new Map(own.map((g) => [g.id, day.get(g.id) ?? g.sessionMinutes]))
}

/**
 * What is in the way, or null: AWAY (S2717: he is off that day), another session at that hour (its name and time), or — S2636 — a session
 * in ANOTHER branch that day with no time for the road (isRoad(): only a Super Admin goes past it). `groupId` = the session being placed:
 * it is never in its own way. `mode` empty = a branch session.
 */
export async function busyOnDate(teacherId: string, day: string, s: { time: string; minutes?: number | null; groupId: string; mode?: Mode }): Promise<string | null> {
  const date = new Date(`${day}T00:00:00Z`)
  if (await prisma.teacherAbsence.count({ where: { teacherId, date, status: 'APPROVED', OR: [{ scope: 'FULL_DAY' }, { classSectionId: s.groupId }] } })) return AWAY
  // S2674: on an approved leave = off, also on a day he had no session of his own (then there is no absence row)
  if (await teacherOnLeave(teacherId, day)) return AWAY
  const [offers, covers, settings] = await Promise.all([
    prisma.subjectOffering.findMany({ where: { teacherId, classSection: { isActive: true, status: 'ACTIVE' } }, select: { classSectionId: true } }),
    prisma.substituteAssignment.findMany({ where: { date, status: 'CONFIRMED', OR: [{ substituteTeacherId: teacherId }, { originalTeacherId: teacherId }] }, select: { classSectionId: true, substituteTeacherId: true } }),
    getRoomsSettings(),
  ])
  const covering = covers.filter((c) => c.substituteTeacherId === teacherId).map((c) => c.classSectionId)
  const covered = new Set(covers.filter((c) => c.substituteTeacherId !== teacherId).map((c) => c.classSectionId))
  const ids = [...new Set([...offers.map((o) => o.classSectionId).filter((id) => !covered.has(id)), ...covering])].filter((id) => id !== s.groupId)
  if (!ids.length) return null
  const [groups, minutes, own, travel] = await Promise.all([
    occurrencesFor({ groupIds: ids }, day, day, { pastCycle: true }),
    lengthsOn(ids, date),
    (s.mode ?? 'BRANCH') === 'BRANCH' ? prisma.classSection.findUnique({ where: { id: s.groupId }, select: { campusId: true } }) : null,
    travelPairs(),
  ])
  for (const g of groups) {
    const o = g.occurrences.find((x) => x.date === day && !!x.time && x.mode !== 'RECORDED' && TAKES_TIME.includes(x.status)
      && overlapsBy(s.time, s.minutes || settings.sessionMinutes, x.time, minutes.get(g.id) || settings.sessionMinutes))
    if (o) return `${g.label} ${o.time}`
  }
  if (!own) return null
  const there = groups.filter((g) => g.campusId !== own.campusId).flatMap((g) => g.occurrences.filter((x) => x.date === day && !!x.time && x.mode === 'BRANCH' && TAKES_TIME.includes(x.status))
    .map((x) => ({ label: `${g.label} ${x.time}`, time: x.time, minutes: minutes.get(g.id) || settings.sessionMinutes, road: travelMinutes(travel, own.campusId, g.campusId) })))
  const far = roadClash({ time: s.time, minutes: s.minutes || settings.sessionMinutes }, there)
  return far && roadText(far)
}

/** When one session of a group is on that day (null = it has none); a cancelled one still says its time (`off`). */
export async function sessionTime(groupId: string, day: string): Promise<{ time: string; minutes: number | null; mode: Mode; off: boolean } | null> {
  const [[g], minutes] = await Promise.all([occurrencesFor({ groupIds: [groupId] }, day, day, { pastCycle: true }), lengthsOn([groupId], new Date(`${day}T00:00:00Z`))])
  const o = g?.occurrences.find((x) => x.date === day && !!x.time)
  return o ? { time: o.time, minutes: minutes.get(groupId) ?? null, mode: o.mode, off: o.status === 'CANCELLED' } : null
}
