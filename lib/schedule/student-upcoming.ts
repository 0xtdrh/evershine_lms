/**
 * "My next sessions" for the student / parent portal (2026-10-17): the coming sessions of the student's active groups
 * on their real dates, with holidays ("postponed"), cancellations and makeup sessions — the same maths as the groups
 * calendar (buildOccurrences + holidays + extra sessions). No instructor names (portal rule). Server-only.
 */

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { buildOccurrences, cleanSlots, toDay, type OccurrenceStatus } from '@/lib/groups/schedule-calendar'
import { groupExceptions } from '@/lib/groups/calendar-exceptions'

export interface UpcomingSession {
  groupId: string
  group: string
  course: string | null
  date: string
  time: string
  status: OccurrenceStatus
  sessionNumber: number | null
  totalSessions: number
  isExtra: boolean
  /** a02: BRANCH / ONLINE / RECORDED (a one-off change for this student wins) */
  mode: 'BRANCH' | 'ONLINE' | 'RECORDED'
  cancelReason: string | null
  /** S2403: «what to bring» for this session (session > level > course > track); only on each group's next session */
  bring?: { ar: string; en: string } | null
}

const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)

export interface WaitingGroup { groupId: string; group: string; course: string | null; state: 'WAITING_COUNT' | 'READY'; expectedStartDate: string | null; firstSession: string | null }

export async function studentUpcomingSessions(studentId: string, opts: { days?: number; limit?: number } = {}): Promise<{ today: string; sessions: UpcomingSession[]; waiting: WaitingGroup[] }> {
  const today = cairoToday()
  const to = addDays(today, opts.days ?? 28)
  const enrollments = await prisma.studentEnrollment.findMany({
    where: { studentId, status: 'ACTIVE', classSection: { isActive: true, status: 'ACTIVE', levelId: { not: null } } },
    select: {
      classSection: {
        select: {
          id: true, className: true, sectionName: true, campusId: true, scheduleSlots: true, startDate: true, currentCycleStartDate: true,
          cycleSessions: true, level: { select: { name: true, numberOfSessions: true, numberOfMonths: true, pricingType: true, subject: { select: { name: true } } } },
        },
      },
    },
  })
  const groups = [...new Map(enrollments.map((e) => [e.classSection.id, e.classSection])).values()]
  if (!groups.length) return { today, sessions: [], waiting: [] }
  const ids = groups.map((g) => g.id)

  const heldRows = await prisma.$queryRaw<{ g: string; d: string }[]>`
    SELECT e.classSectionId AS g, DATE_FORMAT(r.attendanceDate, '%Y-%m-%d') AS d
      FROM EnrollmentAttendanceRecord r
      JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId
     WHERE e.classSectionId IN (${Prisma.join(ids)})
     GROUP BY e.classSectionId, d`
  const heldBy = new Map<string, string[]>()
  for (const r of heldRows) heldBy.set(r.g, [...(heldBy.get(r.g) ?? []), r.d])
  const [logs, cancelledRows, exceptions, mine] = await Promise.all([
    prisma.groupSessionLog.findMany({ where: { classSectionId: { in: ids } }, select: { classSectionId: true, sessionDate: true, status: true } }),
    prisma.cancelledSession.findMany({ where: { classSectionId: { in: ids } }, select: { classSectionId: true, date: true, reason: true } }),
    groupExceptions(groups.map((g) => ({ id: g.id, campusId: g.campusId }))),
    // a02: this student attends some sessions another way (e.g. online while travelling)
    prisma.studentSessionMode.findMany({ where: { studentId, classSectionId: { in: ids } }, select: { classSectionId: true, date: true, mode: true } }),
  ])
  const myMode = new Map(mine.map((m) => [`${m.classSectionId}|${toDay(m.date)}`, m.mode as UpcomingSession['mode']]))
  for (const l of logs.filter((x) => x.status === 'HELD')) heldBy.set(l.classSectionId, [...new Set([...(heldBy.get(l.classSectionId) ?? []), toDay(l.sessionDate)])])
  const cancelledBy = new Map<string, { date: string; reason: string | null }[]>()
  for (const c of cancelledRows) cancelledBy.set(c.classSectionId, [...(cancelledBy.get(c.classSectionId) ?? []), { date: toDay(c.date), reason: c.reason }])
  for (const l of logs.filter((x) => x.status !== 'HELD')) cancelledBy.set(l.classSectionId, [...(cancelledBy.get(l.classSectionId) ?? []), { date: toDay(l.sessionDate), reason: null }])

  const out: UpcomingSession[] = []
  // six phases E2: a group still waiting for its minimum shows no sessions (only "waiting · expected start"); a complete group
  // that has not started yet shows its sessions from the first one
  const { groupStart } = await import('@/lib/groups/start')
  const waiting: WaitingGroup[] = []
  const startFrom = new Map<string, string>()
  for (const g of groups) {
    if (g.startDate) continue
    const s = await groupStart(g.id).catch(() => null)
    if (!s || (s.state !== 'WAITING_COUNT' && s.state !== 'READY')) continue
    waiting.push({ groupId: g.id, group: `${g.className} ${g.sectionName}`.trim(), course: g.level?.subject?.name ?? null, state: s.state, expectedStartDate: s.expectedStartDate, firstSession: s.firstSession })
    if (s.firstSession) startFrom.set(g.id, s.firstSession)
  }
  for (const g of groups) {
    if (waiting.some((w) => w.groupId === g.id && w.state === 'WAITING_COUNT')) continue
    const held = heldBy.get(g.id) ?? []
    const startD = g.currentCycleStartDate ?? g.startDate
    const cycleStart = startD ? toDay(startD) : held.length ? [...held].sort()[0] : null
    const cancelled = cancelledBy.get(g.id) ?? []
    const occ = buildOccurrences({
      id: g.id,
      slots: cleanSlots(g.scheduleSlots),
      completed: false,
      cycleStart,
      sessionsPerCycle: g.level ? sessionsPerCycle(g.level, g.cycleSessions) : 1,
      heldDates: cycleStart ? held.filter((d) => d >= cycleStart) : [],
      cancelledDates: cancelled.map((c) => c.date),
      holidayDates: exceptions.get(g.id)?.holidays ?? [],
      branchHolidayDates: exceptions.get(g.id)?.branchHolidays ?? [],
          onlineHolidayDates: exceptions.get(g.id)?.onlineHolidays ?? [],
      modeOverrides: exceptions.get(g.id)?.modeOverrides ?? {},
      periods: exceptions.get(g.id)?.periods ?? [],
      extras: exceptions.get(g.id)?.extras ?? [],
    }, today, to, today)
    for (const o of occ) {
      if (o.date < today || o.status === 'HELD' || o.status === 'MISSING') continue
      if (startFrom.has(g.id) && o.date < startFrom.get(g.id)!) continue
      out.push({
        groupId: g.id, group: `${g.className} ${g.sectionName}`.trim(), course: g.level?.subject?.name ?? null,
        date: o.date, time: o.time, status: o.status, sessionNumber: o.sessionNumber, totalSessions: o.totalSessions,
        isExtra: !!o.isExtra, mode: myMode.get(`${g.id}|${o.date}`) ?? o.mode, cancelReason: o.status === 'CANCELLED' ? cancelled.find((c) => c.date === o.date)?.reason ?? null : null,
      })
    }
  }
  out.sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))
  const sessions = out.slice(0, opts.limit ?? 8)
  // S2403: the note goes on the first coming (not cancelled) session of each group
  const firsts = new Map<string, UpcomingSession>()
  for (const s of sessions) if (s.status !== 'CANCELLED' && !firsts.has(s.groupId)) firsts.set(s.groupId, s)
  if (firsts.size) {
    const { bringFor, bringKey } = await import('@/lib/bring/engine')
    const items = [...firsts.values()].map((s) => ({ groupId: s.groupId, sessionInCycle: s.isExtra ? null : s.sessionNumber }))
    const notes = await bringFor(items).catch(() => new Map())
    for (const s of firsts.values()) s.bring = notes.get(bringKey(s.groupId, s.isExtra ? null : s.sessionNumber)) ?? null
  }
  return { today, sessions, waiting }
}
