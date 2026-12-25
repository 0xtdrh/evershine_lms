/**
 * S2668 (owner 25/12): the group changed its instructor in the middle of the month — a percentage or a fixed amount for the group is
 * divided by the sessions each one gave (4 sessions, 3 his → three quarters), each by his own rule. Per-session pay and the monthly
 * salary are never divided. A day covered by a confirmed substitute counts for nobody (it has its own settlement).
 */
import { prisma } from '@/lib/prisma'
import { groupsHeHad } from '@/lib/attendance/session-credit'

export interface ShareFacts {
  /** who gave each held session, substitute days left out (null = not written: the group's own instructor) */
  days: { day: string; who: string | null }[]
  owners: Set<string>
  /** instructors who had this group before */
  former: Set<string>
}

/** His part (0–1) of the group's percentage / fixed amount, by the sessions held before `until` (YYYY-MM-DD, not included). Pure. */
export function shareOf(f: ShareFacts, teacherId: string, until?: string): { part: number; mine: number; of: number } {
  const owner = f.owners.has(teacherId)
  if (!f.former.size) return { part: owner ? 1 : 0, mine: 0, of: 0 }
  const held = f.days.filter((d) => (!until || d.day < until) && (d.who === null || f.owners.has(d.who) || f.former.has(d.who)))
  const mine = held.filter((d) => (owner ? d.who === null || f.owners.has(d.who) : d.who === teacherId)).length
  return { part: held.length ? mine / held.length : owner ? 1 : 0, mine, of: held.length }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)

export async function shareFacts(groupId: string): Promise<ShareFacts> {
  const [offerings, records, logs, subs] = await Promise.all([
    prisma.subjectOffering.findMany({ where: { classSectionId: groupId, teacherId: { not: null } }, select: { teacherId: true } }),
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { classSectionId: groupId } }, select: { attendanceDate: true, taughtByTeacherId: true, markedByTeacherId: true } }),
    prisma.groupSessionLog.findMany({ where: { classSectionId: groupId, status: 'HELD' }, select: { sessionDate: true, taughtByTeacherId: true } }),
    prisma.substituteAssignment.findMany({ where: { classSectionId: groupId, status: 'CONFIRMED' }, select: { date: true } }),
  ])
  const owners = new Set(offerings.map((o) => o.teacherId!)), covered = new Set(subs.map((s) => ymd(s.date)))
  const byDay = new Map<string, string | null>()
  for (const r of records) { const k = ymd(r.attendanceDate), who = r.taughtByTeacherId ?? r.markedByTeacherId; if (!byDay.get(k)) byDay.set(k, who) }
  for (const l of logs) { const k = ymd(l.sessionDate); if (!byDay.has(k)) byDay.set(k, l.taughtByTeacherId) }
  const days = [...byDay].filter(([d]) => !covered.has(d)).map(([day, who]) => ({ day, who }))
  const former = new Set<string>()
  // somebody whose name is on a session but who never had the group (the office saved the list) is not in the division
  for (const who of new Set(days.map((d) => d.who))) if (who && !owners.has(who) && (await groupsHeHad(who, [groupId])).size) former.add(who)
  return { days, owners, former }
}
