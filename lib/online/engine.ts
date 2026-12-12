/**
 * L5 online classes (free first step): the group's meeting link, today's sessions with a Join button for the student,
 * and the join log (provisional attendance shown to the instructor in the attendance screen). Server-only.
 */

import { prisma } from '@/lib/prisma'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { cairoDateTimeToUtc, cairoToday } from '@/lib/dates/cairo'
import { joinWindow } from './rules'

const dateOnly = (s: string) => new Date(`${s}T00:00:00.000Z`)

/** Today's online sessions of a student's groups (link only while Join is open). */
export async function myOnlineSessions(studentId: string, now = new Date()) {
  const enr = await prisma.studentEnrollment.findMany({
    // a02 M1 batch 6: a group with only a link for today counts too
    where: { studentId, status: 'ACTIVE', classSection: { status: 'ACTIVE', OR: [{ onlineMeetingUrl: { not: null } }, { id: { in: (await prisma.sessionMeetingLink.findMany({ where: { date: dateOnly(cairoToday(now)) }, select: { classSectionId: true } })).map((l) => l.classSectionId) } }] } },
    select: { classSectionId: true, classSection: { select: { className: true, sectionName: true, scheduleSlots: true } } },
  })
  if (!enr.length) return []
  const today = cairoToday(now)
  const occ = await occurrencesFor({ groupIds: enr.map((e) => e.classSectionId) }, today, today)
  const joins = await prisma.onlineJoin.findMany({ where: { studentId, sessionDate: dateOnly(today) }, select: { classSectionId: true, joinedAt: true } })
  // a02: Join is for ONLINE sessions (or a student attending this one online); a group whose slots have no way set
  // keeps the old behaviour (a link = an online class)
  const mine = await prisma.studentSessionMode.findMany({ where: { studentId, date: dateOnly(today) }, select: { classSectionId: true, mode: true } })
  const hasWays = (gid: string) => {
    const slots = enr.find((e) => e.classSectionId === gid)?.classSection.scheduleSlots
    return Array.isArray(slots) && (slots as { mode?: string }[]).some((x) => x.mode && x.mode !== 'BRANCH')
  }
  const out = []
  // S60 (12/12): a NEW group's sessions are NOT_STARTED until its first attendance — so its first online session could never
  // be joined. It counts when attendance may be taken (not waiting for its minimum, not cancelled), the same rule as attendance.
  const { attendanceBlock } = await import('@/lib/groups/start')
  for (const g of occ) {
    const firstOk = g.occurrences.some((x) => x.date === today && x.status === 'NOT_STARTED') && !(await attendanceBlock(g.id))
    for (const o of g.occurrences.filter((x) => x.date === today && (x.status === 'SCHEDULED' || x.status === 'HELD' || (firstOk && x.status === 'NOT_STARTED')) && x.time)) {
      const online = o.mode === 'ONLINE' || mine.some((m) => m.classSectionId === g.id && m.mode === 'ONLINE') || (!hasWays(g.id) && o.mode === 'BRANCH')
      if (!online) continue
      const start = cairoDateTimeToUtc(o.date, o.time)
      const w = joinWindow(start, null, now)
      if (!w.open && !w.upcoming) continue
      const label = enr.find((e) => e.classSectionId === g.id)
      out.push({
        groupId: g.id, group: `${label?.classSection.className ?? ''} ${label?.classSection.sectionName ?? ''}`.trim(), start, opensAt: w.opens,
        canJoin: w.open, joinedAt: joins.find((j) => j.classSectionId === g.id)?.joinedAt ?? null, sessionNumber: o.sessionNumber,
      })
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime())
}

/** The student (or the parent for a young child) presses Join: logged once per session, returns the link. */
export async function joinOnline(studentId: string, groupId: string, userId: string, now = new Date()): Promise<{ ok: boolean; url?: string; message?: string }> {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { onlineMeetingUrl: true } })
  // a02 M1 batch 6: today's own link wins over the group link
  const own = await prisma.sessionMeetingLink.findUnique({ where: { classSectionId_date: { classSectionId: groupId, date: dateOnly(cairoToday(now)) } }, select: { url: true } })
  const link = own?.url ?? g?.onlineMeetingUrl ?? null
  if (!link) return { ok: false, message: 'This group has no online class link · الجروب ده ملوش لينك حصة أونلاين' }
  const session = (await myOnlineSessions(studentId, now)).find((s) => s.groupId === groupId)
  if (!session) return { ok: false, message: 'There is no online session of this group today · مفيش حصة أونلاين للجروب ده النهارده' }
  if (!session.canJoin) return { ok: false, message: ((t) => `Join opens at ${t} · الدخول بيفتح الساعة ${t}`)(session.opensAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })) }
  const sessionDate = dateOnly(cairoToday(now))
  await prisma.onlineJoin.upsert({
    where: { classSectionId_studentId_sessionDate: { classSectionId: groupId, studentId, sessionDate } },
    create: { classSectionId: groupId, studentId, sessionDate, userId },
    update: {},
  })
  return { ok: true, url: link }
}

/** Who joined a group's online session on a date (for the attendance screen). */
export async function onlineJoinsOn(groupId: string, date: string) {
  const rows = await prisma.onlineJoin.findMany({ where: { classSectionId: groupId, sessionDate: dateOnly(date) }, select: { studentId: true, joinedAt: true } })
  return new Map(rows.map((r) => [r.studentId, r.joinedAt]))
}
