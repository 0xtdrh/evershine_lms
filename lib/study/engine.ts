/** S2795 (server): the days a child studied — time on the platform (UserActivityDay) + the sessions he came to. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { firstDay, studyBoard, type DayIn } from './rules'

export async function childStudyBoard(studentId: string) {
  const today = cairoToday(), from = new Date(`${firstDay(today)}T00:00:00Z`)
  const s = await prisma.student.findUnique({ where: { id: studentId }, select: { userId: true } })
  const [use, came] = await Promise.all([
    s?.userId ? prisma.userActivityDay.findMany({ where: { userId: s.userId, day: { gte: from } }, select: { day: true, activeSeconds: true } }) : [],
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { studentId }, attendanceDate: { gte: from }, status: { in: ['PRESENT', 'LATE'] } }, select: { attendanceDate: true } }),
  ])
  const days = new Map<string, DayIn>(), at = (d: Date) => { const k = d.toISOString().slice(0, 10), v = days.get(k) ?? { seconds: 0, session: false }; days.set(k, v); return v }
  for (const u of use) at(u.day).seconds += u.activeSeconds
  for (const c of came) at(c.attendanceDate).session = true
  return studyBoard(days, today)
}
