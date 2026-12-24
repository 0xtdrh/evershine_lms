/** S2424: the facts of the commitment report from the database (rules: lib/partners/commitment.ts). Never money, never names. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { groupsOccurrences } from '@/lib/schedule/group-occurrences'
import { commitmentOf, type Commitment } from '@/lib/partners/commitment'

const d = (s: string) => new Date(`${s}T00:00:00Z`)

/** `from` / `to` = YYYY-MM-DD (to is cut at yesterday: a session today is not missed yet). `only` = a class teacher's groups. */
export async function partnerCommitment(partnerId: string, from: string, to: string, only: string[] | null = null): Promise<Commitment> {
  const today = cairoToday()
  const y = new Date(d(today).getTime() - 86_400_000).toISOString().slice(0, 10)
  const end = to < y ? to : y
  const places = (await prisma.campus.findMany({ where: { partnerId }, select: { id: true } })).map((p) => p.id)
  const groups = places.length ? await prisma.classSection.findMany({ where: { campusId: { in: places }, kind: { not: 'RECORDED' }, ...(only && { id: { in: only } }) }, select: { id: true } }) : []
  const ids = groups.map((g) => g.id)
  if (!ids.length || from > end) return commitmentOf({ held: 0, missed: 0, cancelledByUs: 0, cancelledByPartner: 0, ownInstructor: 0, taughtKnown: 0, substitutes: 0, replyHours: [], openRequests: 0 })
  const range = { gte: d(from), lte: d(end) }
  const [occ, logs, taught, mains, subs, requests, cancelledRows] = await Promise.all([
    // missed sessions: only groups still running have a timetable to miss
    groupsOccurrences(ids, from, end),
    prisma.groupSessionLog.findMany({ where: { classSectionId: { in: ids }, sessionDate: range }, select: { classSectionId: true, sessionDate: true, status: true } }),
    prisma.$queryRawUnsafe<{ g: string; d: string; t: string | null }[]>(
      `SELECT e.classSectionId AS g, DATE_FORMAT(r.attendanceDate, '%Y-%m-%d') AS d, MAX(COALESCE(r.taughtByTeacherId, r.markedByTeacherId)) AS t
         FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId
        WHERE e.classSectionId IN (${ids.map(() => '?').join(',')}) AND r.attendanceDate BETWEEN ? AND ?
        GROUP BY e.classSectionId, d`, ...ids, from, end),
    prisma.subjectOffering.findMany({ where: { classSectionId: { in: ids }, teacherId: { not: null } }, orderBy: { createdAt: 'desc' }, select: { classSectionId: true, teacherId: true } }),
    prisma.substituteAssignment.count({ where: { classSectionId: { in: ids }, status: 'CONFIRMED', date: range } }),
    prisma.partnerRequest.findMany({ where: { partnerId, side: 'PARTNER', createdAt: { gte: d(from), lte: new Date(d(end).getTime() + 86_399_999) } }, select: { status: true, createdAt: true, decidedAt: true } }),
    // sessions WE cancelled (an instructor absent with no substitute, …)
    prisma.cancelledSession.count({ where: { classSectionId: { in: ids }, date: range } }),
  ])
  const key = (g: string, day: Date | string) => `${g}|${typeof day === 'string' ? day : day.toISOString().slice(0, 10)}`
  const partnerCancelled = logs.filter((l) => l.status === 'CANCELLED_PARTNER')
  const ourCancelled = logs.filter((l) => l.status === 'CANCELLED_TECHNOVA').length + cancelledRows
  // held = a day with attendance, or a «held» line for a class without names (counted once)
  const heldDays = new Set([...taught.map((t) => key(t.g, t.d)), ...logs.filter((l) => l.status === 'HELD').map((l) => key(l.classSectionId, l.sessionDate))])
  const partnerDays = new Set(partnerCancelled.map((c) => key(c.classSectionId, c.sessionDate)))
  const main = new Map<string, string>()
  for (const m of mains) if (!main.has(m.classSectionId)) main.set(m.classSectionId, m.teacherId!)
  const missed = occ.filter((o) => o.status === 'MISSING' && !partnerDays.has(key(o.groupId, o.date)) && !heldDays.has(key(o.groupId, o.date))).length
  const known = taught.filter((t) => t.t)
  return commitmentOf({
    held: heldDays.size, missed, cancelledByUs: ourCancelled, cancelledByPartner: partnerCancelled.length,
    ownInstructor: known.filter((t) => main.get(t.g) === t.t).length, taughtKnown: known.length, substitutes: subs,
    replyHours: requests.filter((r) => r.decidedAt).map((r) => (r.decidedAt!.getTime() - r.createdAt.getTime()) / 3_600_000),
    openRequests: requests.filter((r) => r.status === 'OPEN').length,
  })
}
