/**
 * Staff leaves and the rest of the system (staff review 25/12):
 *  - S2674: an approved leave of an instructor opens an approved absence for every day he teaches, so his sessions ask for a
 *    substitute (today's tasks, the substitutes screen) instead of staying on him;
 *  - S2675: who is on leave today — automatic work goes to somebody else;
 *  - a leave taken back frees the days and tells the substitutes.
 * The absences carry the leave in their id (leaveAbsenceId): no second row ever, and one cancelled by hand stays cancelled.
 */
import { prisma } from '@/lib/prisma'
import { cairoDateTimeToUtc, cairoToday } from '@/lib/dates/cairo'
import { cutText } from '@/lib/db/note'
import { getTeacherSessionsOnDate } from '@/lib/teachers/schedule'
import { leaveAbsenceId, leaveDaysFrom } from './rules'

const dayStart = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`)

/** Which of these people have an approved leave on that day. */
export async function onLeaveOn(userIds: string[], day: string = cairoToday()): Promise<Set<string>> {
  if (!userIds.length) return new Set()
  const rows = await prisma.leaveRequest.findMany({
    where: { applicantId: { in: userIds }, onBehalfOfStudentId: null, status: 'APPROVED', startDate: { lte: new Date(`${day}T23:59:59.999Z`) }, endDate: { gte: dayStart(day) } },
    select: { applicantId: true },
  })
  return new Set(rows.map((r) => r.applicantId))
}

/** The people who are at work today; everybody when all of them are away (the work must land on somebody). */
export async function atWork(userIds: string[]): Promise<string[]> {
  const away = await onLeaveOn(userIds)
  const here = userIds.filter((id) => !away.has(id))
  if (here.length) return here
  // S2682: all away → who stands in for them
  const deputies = [...new Set((await (await import('@/lib/approvals/engine')).deputiesOf(userIds)).values())]
  return deputies.length ? deputies : userIds
}

/** Is this instructor on an approved leave that day? A leave day cancelled by hand (he comes after all) does not count. */
export async function teacherOnLeave(teacherId: string, day: string): Promise<boolean> {
  const t = await prisma.teacher.findUnique({ where: { id: teacherId }, select: { userId: true } })
  if (!t) return false
  const leaves = await prisma.leaveRequest.findMany({
    where: { applicantId: t.userId, onBehalfOfStudentId: null, status: 'APPROVED', startDate: { lte: new Date(`${day}T23:59:59.999Z`) }, endDate: { gte: dayStart(day) } },
    select: { id: true },
  })
  if (!leaves.length) return false
  const back = await prisma.teacherAbsence.count({ where: { id: { in: leaves.map((l) => leaveAbsenceId(l.id, day)) }, status: 'CANCELLED' } })
  return back < leaves.length
}

/** Open the absences of an approved leave. Returns how many days / sessions now need a substitute (0 for anyone who does not teach). */
export async function openLeaveAbsences(leaveId: string, byUserId: string | null): Promise<{ days: number; sessions: number }> {
  const leave = await prisma.leaveRequest.findUnique({ where: { id: leaveId } })
  if (!leave || leave.status !== 'APPROVED' || leave.onBehalfOfStudentId) return { days: 0, sessions: 0 }
  const teacher = await prisma.teacher.findUnique({ where: { userId: leave.applicantId }, select: { id: true } })
  if (!teacher) return { days: 0, sessions: 0 }
  const now = new Date()
  let days = 0, sessions = 0
  // S2718: also the days he only covers for a colleague
  await (await import('@/lib/teachers/cover-drop')).dropCoversOf(teacher.id, leaveDaysFrom(leave.startDate, leave.endDate, cairoToday()), byUserId)
  for (const day of leaveDaysFrom(leave.startDate, leave.endDate, cairoToday())) {
    const date = dayStart(day)
    // a session of today that already began is not an absence
    const list = (await getTeacherSessionsOnDate(teacher.id, date)).filter((s) => { const at = cairoDateTimeToUtc(day, s.time); return !at || at > now })
    if (!list.length) continue
    const id = leaveAbsenceId(leaveId, day)
    const same = await prisma.teacherAbsence.findFirst({ where: { OR: [{ id }, { teacherId: teacher.id, date, scope: 'FULL_DAY', status: 'APPROVED' }] }, select: { id: true } })
    if (same) continue
    const answer = { status: 'APPROVED' as const, respondedBy: byUserId, respondedAt: now }
    // a request of the same day still waiting is answered by the leave, not doubled
    const waiting = await prisma.teacherAbsence.updateMany({ where: { teacherId: teacher.id, date, scope: 'FULL_DAY', status: 'PENDING' }, data: answer })
    if (!waiting.count) {
      await prisma.teacherAbsence.createMany({ data: [{ id, teacherId: teacher.id, date, scope: 'FULL_DAY', reason: cutText(`إجازة · Leave: ${leave.reason}`, 190), ...answer }], skipDuplicates: true })
    }
    days++; sessions += list.length
  }
  return { days, sessions }
}

/** A leave was taken back: its coming days are free again, and every substitute asked for them is told. */
export async function closeLeaveAbsences(leaveId: string): Promise<{ days: number; substitutes: number }> {
  const rows = await prisma.teacherAbsence.findMany({
    where: { id: { startsWith: `lv-${leaveId}-` }, date: { gte: dayStart(cairoToday()) }, status: 'APPROVED' },
    select: { id: true, date: true, substitutes: { where: { status: { not: 'DECLINED' } }, select: { id: true, substituteTeacher: { select: { userId: true } }, classSection: { select: { className: true, sectionName: true } } } } },
  })
  const subs = rows.flatMap((r) => r.substitutes.map((s) => ({ ...s, day: r.date.toISOString().slice(0, 10) })))
  await prisma.$transaction([
    prisma.teacherAbsence.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { status: 'CANCELLED' } }),
    prisma.substituteAssignment.updateMany({ where: { id: { in: subs.map((s) => s.id) } }, data: { status: 'DECLINED' } }),
  ])
  await tellSubstitutesNotNeeded(subs.map((s) => ({ id: s.id, userId: s.substituteTeacher.userId, group: `${s.classSection.className} ${s.classSection.sectionName}`, day: s.day })))
  return { days: rows.length, substitutes: subs.length }
}

/** The session they were asked to cover is given by its own instructor after all. */
export async function tellSubstitutesNotNeeded(list: { id: string; userId: string; group: string; day: string }[]) {
  if (!list.length) return
  try {
    await prisma.notification.createMany({
      data: list.map((s) => ({
        userId: s.userId, type: 'SUBSTITUTE_CANCELLED', relatedId: s.id,
        title: 'You no longer cover this session', message: cutText(`${s.group} on ${s.day}: its own instructor is back.`, 190),
        titleAr: 'مش محتاجين تغطية الحصة دي', messageAr: cutText(`${s.group} يوم ${s.day}: مدربها الأصلي راجع.`, 190),
      })),
    })
  } catch (e) { console.error('[LEAVES] substitutes not told', e) }
}

/** Daily: sessions added after the approval (a new group, an extra session) get their absence too. */
export async function leavesDailyJob() {
  const open = await prisma.leaveRequest.findMany({ where: { status: 'APPROVED', onBehalfOfStudentId: null, applicantRole: 'TEACHER', endDate: { gte: dayStart(cairoToday()) } }, select: { id: true, reviewedBy: true } })
  let days = 0
  for (const l of open) days += (await openLeaveAbsences(l.id, l.reviewedBy)).days
  return { leaves: open.length, days }
}
