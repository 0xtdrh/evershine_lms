/**
 * S2671 (owner 25/12): nobody in two places at once. An extra / makeup session, a substitute, a child added to a group: when the
 * instructor, the room or that child is busy the save is refused and names the other session and its time; only a manager may go on
 * (it is written who did). A session for a WHOLE group where some children have another session: a warning with their names.
 * Texts are «English · عربي». Server only.
 */
import { prisma } from '@/lib/prisma'
import { errorResponse } from '@/lib/api-response'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { cleanSlots, type Occurrence } from '@/lib/groups/schedule-calendar'
import { findGroupInstructorOffering } from '@/lib/groups/instructor'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { getRoomsSettings } from '@/lib/rooms/engine'
import { overlapsBy } from '@/lib/rooms/rules'
import type { Mode } from '@/lib/delivery/modes'
import { isStopManager as isManager } from '@/lib/students/stop-rules'
import { busyOnDate, busyText, isRoad } from '@/lib/teachers/busy-on-date'

export interface Clash { hard: boolean; text: string; /** S2636: two branches with no time for the road: a Super Admin only */ superOnly?: boolean }
const LIVE = ['SCHEDULED', 'NOT_STARTED', 'HELD']
const live = (o: Occurrence, day: string) => o.date === day && !!o.time && o.mode !== 'RECORDED' && LIVE.includes(o.status)
const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], DAY_AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت']
const labelOf = (g: { className: string; sectionName: string }) => `${g.className} ${g.sectionName}`.trim()
/** a child's place that is really his now */
const IN = { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never[] }

/** An answer of busyOnDate() as a clash. */
export const busyClash = (busy: string): Clash => ({ hard: true, text: busyText(busy), superOnly: isRoad(busy) })

/** What is in the way of one session of a group on a real date: its instructor, its room, its children. */
export async function sessionClashes(groupId: string, day: string, time: string): Promise<Clash[]> {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { campusId: true, scheduleSlots: true, sessionMinutes: true, campus: { select: { roomMode: true } }, enrollments: { where: { status: IN }, select: { studentId: true } } } })
  if (!g) return []
  const out: Clash[] = [], date = new Date(`${day}T00:00:00Z`), minutes = (await getRoomsSettings()).sessionMinutes, mine = g.sessionMinutes || minutes
  const teacherId = (await findGroupInstructorOffering(groupId, (await getActiveAcademicYear())?.id))?.teacherId
  const online = (await prisma.sessionModeOverride.findUnique({ where: { classSectionId_date: { classSectionId: groupId, date } }, select: { mode: true } }))?.mode
  const busy = teacherId && await busyOnDate(teacherId, day, { time, minutes: g.sessionMinutes, groupId, mode: online as Mode | undefined })
  if (busy) out.push(busyClash(busy))

  if ((!online || online === 'BRANCH') && (g.campus.roomMode === 'FIXED' || g.campus.roomMode === 'DAILY')) {
    const at = (await occurrencesFor({ campusId: g.campusId }, day, day, { pastCycle: true })).filter((x) => x.id !== groupId)
    const rows = await prisma.classSection.findMany({ where: { id: { in: at.map((x) => x.id) } }, select: { id: true, scheduleSlots: true, sessionMinutes: true } })
    const there = at.flatMap((x) => { const r = rows.find((y) => y.id === x.id); return x.occurrences.filter((o) => live(o, day) && o.mode === 'BRANCH' && overlapsBy(time, mine, o.time, r?.sessionMinutes || minutes)).map((o) => ({ id: x.id, label: x.label, time: o.time, slots: cleanSlots(r?.scheduleSlots) })) })
    const wd = date.getUTCDay()
    if (g.campus.roomMode === 'DAILY') {
      const have = (await prisma.roomDayCount.findUnique({ where: { campusId_dayOfWeek: { campusId: g.campusId, dayOfWeek: wd } }, select: { count: true } }))?.count ?? 0
      if (there.length >= have) out.push({ hard: true, text: `No free room at ${time}: ${there.map((t) => `${t.label} (${t.time})`).join(', ') || 'no rooms that day'} · مفيش قاعة فاضية الساعة ${time}: ${there.map((t) => `${t.label} (${t.time})`).join('، ') || 'مفيش قاعات اليوم ده'}` })
    } else {
      const moved = new Map((await prisma.sessionRoomOverride.findMany({ where: { date, classSectionId: { in: [groupId, ...there.map((t) => t.id)] } }, select: { classSectionId: true, roomId: true } })).map((m) => [m.classSectionId, m.roomId]))
      const own = cleanSlots(g.scheduleSlots), usual = [...new Set(own.map((s) => s.roomId).filter(Boolean))]
      const room = moved.get(groupId) ?? own.find((s) => s.dayOfWeek === wd)?.roomId ?? (usual.length === 1 ? usual[0] : null)
      const taken = room && there.find((t) => (moved.get(t.id) ?? t.slots.find((s) => s.dayOfWeek === wd && s.time === t.time)?.roomId ?? null) === room)
      if (taken) {
        const name = (await prisma.room.findUnique({ where: { id: room! }, select: { name: true } }))?.name ?? ''
        out.push({ hard: true, text: `${name} is taken by ${taken.label} at ${taken.time} · ${name} محجوزة لـ ${taken.label} الساعة ${taken.time}` })
      }
    }
  }

  const kids = g.enrollments.map((e) => e.studentId)
  const others = kids.length ? await prisma.studentEnrollment.findMany({ where: { studentId: { in: kids }, status: IN, classSectionId: { not: groupId }, classSection: { isActive: true, status: 'ACTIVE' } }, select: { classSectionId: true, student: { select: { firstName: true, lastName: true } }, classSection: { select: { sessionMinutes: true } } } }) : []
  if (others.length) {
    const occ = new Map((await occurrencesFor({ groupIds: [...new Set(others.map((o) => o.classSectionId))] }, day, day, { pastCycle: true })).map((x) => [x.id, x]))
    const names = others.flatMap((o) => { const x = occ.get(o.classSectionId), s = x?.occurrences.find((y) => live(y, day) && overlapsBy(time, mine, y.time, o.classSection.sessionMinutes || minutes)); return s ? [`${o.student.firstName} ${o.student.lastName} (${x!.label} ${s.time})`] : [] })
    if (names.length) out.push({ hard: false, text: `These children have another session then: ${names.join(', ')} · الأطفال دول عندهم حصة تانية في نفس الوقت: ${names.join('، ')}` })
  }
  return out
}

/** One child and one group: does a weekly time of his other groups fall on this group's times? */
export async function childClash(studentId: string, groupId: string, leaving?: string): Promise<Clash[]> {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { scheduleSlots: true, sessionMinutes: true } })
  return childClashAt(studentId, g?.scheduleSlots, g?.sessionMinutes, [groupId, ...(leaving ? [leaving] : [])])
}

/** The same for times that are not a group yet (a One-to-One being booked or moved). `not` = groups left out. */
export async function childClashAt(studentId: string, slots: unknown, minutes: number | null | undefined, not: string[]): Promise<Clash[]> {
  const sel = { id: true, className: true, sectionName: true, scheduleSlots: true, sessionMinutes: true } as const
  const [others, { sessionMinutes }] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { studentId, status: IN, classSectionId: { notIn: not }, classSection: { isActive: true, status: 'ACTIVE' } }, select: { classSection: { select: sel } } }),
    getRoomsSettings(),
  ])
  for (const s of cleanSlots(slots)) for (const o of others) for (const t of cleanSlots(o.classSection.scheduleSlots)) {
    if (s.dayOfWeek !== t.dayOfWeek || s.mode === 'RECORDED' || t.mode === 'RECORDED') continue
    if (overlapsBy(s.time, minutes || sessionMinutes, t.time, o.classSection.sessionMinutes || sessionMinutes)) {
      const name = labelOf(o.classSection)
      return [{ hard: true, text: `The student already has a session at this time: ${name}, ${DAY_EN[t.dayOfWeek]} ${t.time} · الطالب عنده حصة في نفس الميعاد: ${name}، ${DAY_AR[t.dayOfWeek]} ${t.time}` }]
    }
  }
  return []
}

/** S2672: a group moves to other weekly times: which of its children have another group then (their names, a warning). */
export async function groupMoveClashes(groupId: string, slots: unknown): Promise<Clash[]> {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { sessionMinutes: true, enrollments: { where: { status: IN }, select: { studentId: true, student: { select: { firstName: true, lastName: true } } } } } })
  if (!g) return []
  const names: string[] = []
  for (const e of g.enrollments) if ((await childClashAt(e.studentId, slots, g.sessionMinutes, [groupId])).length) names.push(`${e.student.firstName} ${e.student.lastName}`.trim())
  return names.length ? [{ hard: false, text: `These children have another group at the new time: ${names.join(', ')} · الأطفال دول عندهم جروب تاني في الميعاد الجديد: ${names.join('، ')}` }] : []
}

/**
 * The answer for the screen, or null = go on. CLASH_STOP = ask a manager; CLASH_ASK = show it and send again with `goAhead`.
 * Going on is written in the change log on `entityId`.
 */
export async function clashAnswer(user: { id: string; role: string }, clashes: Clash[], goAhead: boolean | undefined, on: { entityType: string; entityId: string; more?: object }): Promise<Response | null> {
  if (!clashes.length) return null
  const [en, ar] = [0, 1].map((i) => clashes.map((c) => c.text.split(' · ')[i] ?? c.text).join('\n'))
  if (clashes.some((c) => c.superOnly) && user.role !== 'SUPER_ADMIN') return errorResponse('CLASH_STOP', `${en}\nOnly the Super Admin can go on. · ${ar}\nالـ Super Admin بس يقدر يكمّل.`, 409)
  if (clashes.some((c) => c.hard) && !isManager(user.role)) return errorResponse('CLASH_STOP', `${en}\nOnly a manager can go on. · ${ar}\nالمدير بس يقدر يكمّل.`, 409)
  if (!goAhead) return errorResponse('CLASH_ASK', `${en} · ${ar}`, 409)
  await prisma.auditLog.create({ data: { userId: user.id, action: 'CLASH_ACCEPTED', entityType: on.entityType, entityId: on.entityId, changes: { ...on.more, clashes: clashes.map((c) => c.text) } } })
  return null
}

export const clashAccepted = (entityId: string) => prisma.auditLog.count({ where: { action: 'CLASH_ACCEPTED', entityId } })
