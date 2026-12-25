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

const TAKES_TIME = ['SCHEDULED', 'NOT_STARTED', 'HELD']

/** The label of the session in the way, or null. `groupId` = the session being placed: it is never in its own way. */
export async function busyOnDate(teacherId: string, day: string, s: { time: string; minutes?: number | null; groupId: string }): Promise<string | null> {
  const date = new Date(`${day}T00:00:00Z`)
  const [offers, covers, settings] = await Promise.all([
    prisma.subjectOffering.findMany({ where: { teacherId, classSection: { isActive: true, status: 'ACTIVE' } }, select: { classSectionId: true } }),
    prisma.substituteAssignment.findMany({ where: { date, status: 'CONFIRMED', OR: [{ substituteTeacherId: teacherId }, { originalTeacherId: teacherId }] }, select: { classSectionId: true, substituteTeacherId: true } }),
    getRoomsSettings(),
  ])
  const covering = covers.filter((c) => c.substituteTeacherId === teacherId).map((c) => c.classSectionId)
  const covered = new Set(covers.filter((c) => c.substituteTeacherId !== teacherId).map((c) => c.classSectionId))
  const ids = [...new Set([...offers.map((o) => o.classSectionId).filter((id) => !covered.has(id)), ...covering])].filter((id) => id !== s.groupId)
  if (!ids.length) return null
  const [groups, own] = await Promise.all([
    occurrencesFor({ groupIds: ids }, day, day, { pastCycle: true }),
    prisma.classSection.findMany({ where: { id: { in: ids } }, select: { id: true, sessionMinutes: true } }),
  ])
  const minutes = new Map(own.map((g) => [g.id, g.sessionMinutes]))
  const clash = groups.find((g) => g.occurrences.some((o) => o.date === day && !!o.time && o.mode !== 'RECORDED' && TAKES_TIME.includes(o.status)
    && overlapsBy(s.time, s.minutes || settings.sessionMinutes, o.time, minutes.get(g.id) || settings.sessionMinutes)))
  return clash?.label ?? null
}

/** When one session of a group is on that day (null = it has none); a cancelled one still says its time. */
export async function sessionTime(groupId: string, day: string): Promise<{ time: string; minutes: number | null; mode: Mode } | null> {
  const [[g], own] = await Promise.all([occurrencesFor({ groupIds: [groupId] }, day, day, { pastCycle: true }), prisma.classSection.findUnique({ where: { id: groupId }, select: { sessionMinutes: true } })])
  const o = g?.occurrences.find((x) => x.date === day && !!x.time)
  return o ? { time: o.time, minutes: own?.sessionMinutes ?? null, mode: o.mode } : null
}

export const busyText = (label: string) => `The instructor already has another session at this time (${label}) · المدرب عنده حصة تانية في نفس الوقت (${label})`
