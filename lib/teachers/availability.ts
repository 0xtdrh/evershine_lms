/**
 * a02 M1 batch 4 (2026-10-31) — instructors' working hours (server). Pure rules: lib/teachers/work-hours.ts.
 * Used when an instructor is given a group, when a group with an instructor changes its schedule, and when substitutes
 * are suggested (only qualified AND free instructors).
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { cleanSlots, cleanTravel, travelMinutes } from '@/lib/groups/schedule-calendar'
import { getSetting } from '@/lib/settings/app-settings'
import { getRoomsSettings } from '@/lib/rooms/engine'
import { cleanHours, hoursCover, teachClash, teachProblem, type TeachSlot, type WorkHours } from './work-hours'
import type { Mode } from '@/lib/delivery/modes'

export async function teacherHours(teacherId: string): Promise<WorkHours[]> {
  const rows = await prisma.teacherWorkHours.findMany({ where: { teacherId }, select: { dayOfWeek: true, fromTime: true, toTime: true, kind: true, campusId: true, onlineOnly: true } })
  return cleanHours(rows)
}

export async function saveTeacherHours(teacherId: string, rows: WorkHours[]) {
  const clean = cleanHours(rows)
  await prisma.$transaction([
    prisma.teacherWorkHours.deleteMany({ where: { teacherId } }),
    prisma.teacherWorkHours.createMany({ data: clean.map((r) => ({ teacherId, dayOfWeek: r.dayOfWeek, fromTime: r.fromTime, toTime: r.toTime, kind: r.kind === 'AVAILABLE' ? 'AVAILABLE' : 'SHIFT', campusId: r.campusId || null, onlineOnly: !!r.onlineOnly })) }),
  ])
  return clean
}

type GroupRow = { id: string; className: string; sectionName: string; campusId: string; scheduleSlots: unknown; sessionMinutes?: number | null }
export const groupTeachSlots = (g: GroupRow, slots?: unknown): TeachSlot[] =>
  cleanSlots(slots ?? g.scheduleSlots).map((s) => ({ groupId: g.id, label: `${g.className} ${g.sectionName}`.trim(), dayOfWeek: s.dayOfWeek, time: s.time, mode: (s.mode ?? 'BRANCH') as Mode, campusId: g.campusId, minutes: g.sessionMinutes }))

/** Weekly sessions of the running groups this instructor teaches (optionally without one group). */
export async function teacherSlots(teacherId: string, exceptGroupId?: string): Promise<TeachSlot[]> {
  const offers = await prisma.subjectOffering.findMany({
    where: { teacherId, classSection: { isActive: true, status: 'ACTIVE', ...(exceptGroupId && { id: { not: exceptGroupId } }) } },
    select: { classSection: { select: { id: true, className: true, sectionName: true, campusId: true, scheduleSlots: true, sessionMinutes: true } } },
  })
  const seen = new Set<string>()
  return offers.flatMap((o) => (seen.has(o.classSection.id) ? [] : (seen.add(o.classSection.id), groupTeachSlots(o.classSection))))
}

/** Travel times between places the company wrote (partners page). */
export const travelPairs = async () => cleanTravel(await getSetting<unknown>('places.travel', { pairs: [] }))

const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت']

/** Message to refuse with when this instructor cannot take this group's sessions, else null. */
export async function checkTeacherForGroup(teacherId: string, g: GroupRow, slots?: unknown): Promise<string | null> {
  const [hours, others, settings, travel, teacher] = await Promise.all([
    teacherHours(teacherId), teacherSlots(teacherId, g.id), getRoomsSettings(), travelPairs(),
    prisma.teacher.findUnique({ where: { id: teacherId }, select: { firstName: true, lastName: true } }),
  ])
  const p = teachProblem(hours, groupTeachSlots(g, slots), others, settings.sessionMinutes, travel)
  if (!p) return null
  const who = `${teacher?.firstName ?? ''} ${teacher?.lastName ?? ''}`.trim()
  const at = `${DAY_EN[p.slot.dayOfWeek]} ${p.slot.time}`, atAr = `${DAY_AR[p.slot.dayOfWeek]} ${p.slot.time}`
  if (p.kind === 'HOURS') return `${who}: ${at} is outside the instructor's working hours · ${who}: ${atAr} برا ساعات العمل المتسجلة للمدرب`
  if (p.kind === 'CLASH') return `${who}: ${at} clashes with ${p.other!.label} · ${who}: ${atAr} متعارض مع ${p.other!.label}`
  const road = travelMinutes(travel, p.slot.campusId, p.other!.campusId)
  if (road) return `${who}: ${at} — not enough time to travel from ${p.other!.label} (${road} min) · ${who}: ${atAr} — الوقت مايكفيش المشوار من ${p.other!.label} (${arCount(road, AR_NOUN.minute)})`
  return `${who}: ${at} — already teaching in another branch that day (${p.other!.label}) · ${who}: ${atAr} — المدرب في فرع تاني اليوم ده (${p.other!.label})`
}

type OneSession = { dayOfWeek: number; time: string; campusId: string; mode?: Mode; minutes?: number | null }
const oneSlot = (s: OneSession): TeachSlot => ({ groupId: '__cover__', label: '', dayOfWeek: s.dayOfWeek, time: s.time, mode: s.mode ?? 'BRANCH', campusId: s.campusId, minutes: s.minutes })

/** Do his working hours cover one session on a real date? Whether another session is in the way that day: busyOnDate (S2633). */
export async function worksAt(teacherId: string, s: Omit<OneSession, 'dayOfWeek'> & { day: string }): Promise<boolean> {
  const [hours, settings] = await Promise.all([teacherHours(teacherId), getRoomsSettings()])
  return hoursCover(hours, oneSlot({ ...s, dayOfWeek: new Date(`${s.day}T00:00:00Z`).getUTCDay() }), settings.sessionMinutes)
}

/** Is this instructor free every week at this time? (hours + no weekly clash) — for a new fixed time, not for one date. */
export async function teacherFreeFor(teacherId: string, s: OneSession, exceptGroupId?: string): Promise<boolean> {
  const [hours, others, settings] = await Promise.all([teacherHours(teacherId), teacherSlots(teacherId, exceptGroupId), getRoomsSettings()])
  const slot = oneSlot(s)
  return hoursCover(hours, slot, settings.sessionMinutes) && !teachClash(slot, others, settings.sessionMinutes)
}
