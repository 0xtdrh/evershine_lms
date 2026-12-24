/**
 * S2408 (owner 24/12): the sessions of SEVERAL groups between two days, on their real dates (holidays, temporary times,
 * cancellations, makeup sessions) — the same maths as the groups calendar and «my next sessions» (buildOccurrences +
 * groupExceptions). No instructor, no money: safe for the partner portal. Server-only.
 * (student-upcoming.ts still has its own copy for one student; S2436 = move it onto this one.)
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { buildOccurrences, cleanSlots, toDay, type OccurrenceStatus } from '@/lib/groups/schedule-calendar'
import { groupExceptions } from '@/lib/groups/calendar-exceptions'

export interface GroupSession {
  groupId: string
  group: string
  course: string | null
  level: string | null
  placeId: string
  date: string
  time: string
  minutes: number
  status: OccurrenceStatus
  sessionNumber: number | null
  totalSessions: number
  isExtra: boolean
  mode: 'BRANCH' | 'ONLINE' | 'RECORDED'
}

export async function groupsOccurrences(groupIds: string[], from: string, to: string): Promise<GroupSession[]> {
  if (!groupIds.length) return []
  const today = cairoToday()
  const groups = await prisma.classSection.findMany({
    where: { id: { in: groupIds }, isActive: true, status: 'ACTIVE' },
    select: {
      id: true, className: true, sectionName: true, campusId: true, scheduleSlots: true, startDate: true, currentCycleStartDate: true, cycleSessions: true, sessionMinutes: true,
      level: { select: { name: true, numberOfSessions: true, numberOfMonths: true, pricingType: true, subject: { select: { name: true } } } },
    },
  })
  if (!groups.length) return []
  const ids = groups.map((g) => g.id)
  const heldRows = await prisma.$queryRaw<{ g: string; d: string }[]>`
    SELECT e.classSectionId AS g, DATE_FORMAT(r.attendanceDate, '%Y-%m-%d') AS d
      FROM EnrollmentAttendanceRecord r
      JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId
     WHERE e.classSectionId IN (${Prisma.join(ids)})
     GROUP BY e.classSectionId, d`
  const heldBy = new Map<string, string[]>()
  for (const r of heldRows) heldBy.set(r.g, [...(heldBy.get(r.g) ?? []), r.d])
  const [logs, cancelledRows, exceptions] = await Promise.all([
    prisma.groupSessionLog.findMany({ where: { classSectionId: { in: ids } }, select: { classSectionId: true, sessionDate: true, status: true } }),
    prisma.cancelledSession.findMany({ where: { classSectionId: { in: ids } }, select: { classSectionId: true, date: true } }),
    groupExceptions(groups.map((g) => ({ id: g.id, campusId: g.campusId }))),
  ])
  for (const l of logs.filter((x) => x.status === 'HELD')) heldBy.set(l.classSectionId, [...new Set([...(heldBy.get(l.classSectionId) ?? []), toDay(l.sessionDate)])])
  const cancelledBy = new Map<string, string[]>()
  for (const c of cancelledRows) cancelledBy.set(c.classSectionId, [...(cancelledBy.get(c.classSectionId) ?? []), toDay(c.date)])
  for (const l of logs.filter((x) => x.status !== 'HELD')) cancelledBy.set(l.classSectionId, [...(cancelledBy.get(l.classSectionId) ?? []), toDay(l.sessionDate)])

  const out: GroupSession[] = []
  for (const g of groups) {
    const held = heldBy.get(g.id) ?? []
    const startD = g.currentCycleStartDate ?? g.startDate
    const cycleStart = startD ? toDay(startD) : held.length ? [...held].sort()[0] : null
    const ex = exceptions.get(g.id)
    const occ = buildOccurrences({
      id: g.id,
      slots: cleanSlots(g.scheduleSlots),
      completed: false,
      cycleStart,
      sessionsPerCycle: g.level ? sessionsPerCycle(g.level, g.cycleSessions) : 1,
      heldDates: cycleStart ? held.filter((d) => d >= cycleStart) : [],
      cancelledDates: cancelledBy.get(g.id) ?? [],
      holidayDates: ex?.holidays ?? [],
      branchHolidayDates: ex?.branchHolidays ?? [],
      onlineHolidayDates: ex?.onlineHolidays ?? [],
      modeOverrides: ex?.modeOverrides ?? {},
      periods: ex?.periods ?? [],
      extras: ex?.extras ?? [],
    }, from, to, today)
    for (const o of occ) {
      out.push({
        groupId: g.id, group: `${g.className} ${g.sectionName ?? ''}`.trim(), course: g.level?.subject?.name ?? null, level: g.level?.name ?? null, placeId: g.campusId,
        date: o.date, time: o.time, minutes: g.sessionMinutes ?? 90, status: o.status, sessionNumber: o.sessionNumber, totalSessions: o.totalSessions, isExtra: !!o.isExtra, mode: o.mode,
      })
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))
}
