/**
 * S2632 + S2718 (owner 26/12): a substitute who said yes cannot come after all — he says so himself, a manager says it for him, or his own
 * leave / absence of that day was approved. The session goes back to «needs a substitute» (today's tasks, the substitutes window) and the
 * people who choose substitutes hear at once. The families are not told: they know another instructor comes, and one still will.
 */
import { prisma } from '@/lib/prisma'
import { cairoDateTimeToUtc, cairoToday, arDay } from '@/lib/dates/cairo'
import { cutText } from '@/lib/db/note'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { teacherOnLeave } from '@/lib/leaves/engine'
import { sessionTime } from './busy-on-date'

const ymd = (d: Date) => d.toISOString().slice(0, 10)
export const DROPPED = 'COVER_DROPPED'

/** Hours until that session starts (negative = it began); null = it has no time that day any more. */
export async function hoursToCover(groupId: string, day: string): Promise<number | null> {
  const at = await sessionTime(groupId, day), start = at && cairoDateTimeToUtc(day, at.time)
  return start ? (start.getTime() - Date.now()) / 3_600_000 : null
}

/** Gives one cover back. False = somebody closed it already. */
export async function dropCover(id: string, by: string | null, note: string): Promise<boolean> {
  const done = await prisma.substituteAssignment.updateMany({ where: { id, status: { not: 'DECLINED' } }, data: { status: 'DECLINED', respondedAt: new Date() } })
  if (!done.count) return false
  try {
    const a = await prisma.substituteAssignment.findUniqueOrThrow({
      where: { id },
      include: { substituteTeacher: { select: { firstName: true, lastName: true, userId: true } }, originalTeacher: { select: { userId: true } }, classSection: { select: { className: true, sectionName: true, campusId: true } } },
    })
    await prisma.auditLog.create({ data: { userId: by ?? a.substituteTeacher.userId, action: DROPPED, entityType: 'SubstituteAssignment', entityId: id, changes: { groupId: a.classSectionId, day: ymd(a.date), note } } })
    const day = ymd(a.date), hours = await hoursToCover(a.classSectionId, day), urgent = hours !== null && hours < 24
    const who = `${a.substituteTeacher.firstName} ${a.substituteTeacher.lastName}`.trim(), group = `${a.classSection.className} ${a.classSection.sectionName}`.trim()
    // a One-to-One the family wanted a substitute for has its own list and its own message
    if (!(await (await import('@/lib/one-to-one/sessions')).substituteDeclined(a.classSectionId, a.date))) {
      const team = (await usersWithPermission('teacher_absences', 'approve', a.classSection.campusId)).filter((u) => u !== by)
      await notifyUsers(team, 'SUBSTITUTE_DROPPED', {
        title: `${urgent ? '🚨 ' : ''}The substitute cannot come`, message: cutText(`${group} on ${day}: ${who} cannot cover it any more (${note}). Choose another one.`, 190),
        titleAr: `${urgent ? '🚨 ' : ''}البديل اعتذر`, messageAr: cutText(`${group} يوم ${arDay(day)}: ${who} مش هيقدر يغطي الحصة (${note}). اختار بديل تاني.`, 190), relatedId: id,
      })
    }
    await prisma.notification.create({ data: { userId: a.originalTeacher.userId, type: 'SUBSTITUTE_DECLINED', relatedId: id, title: 'The substitute cannot come', message: cutText(`${group} on ${day}: we are looking for another one.`, 190), titleAr: 'البديل اعتذر', messageAr: cutText(`${group} يوم ${arDay(day)}: بندوّر على بديل تاني.`, 190) } })
  } catch (e) { console.error('[COVER_DROP] nobody was told', e) }
  return true
}

/** He is off on these days (leave or absence approved): what he promised to cover then, not begun yet, needs somebody else. */
export async function dropCoversOf(teacherId: string, days: string[], by: string | null): Promise<number> {
  const today = cairoToday(), rows = await prisma.substituteAssignment.findMany({
    where: { substituteTeacherId: teacherId, status: { not: 'DECLINED' }, date: { in: days.filter((d) => d >= today).map((d) => new Date(`${d}T00:00:00.000Z`)) } },
    select: { id: true, date: true, classSectionId: true },
  })
  let n = 0
  for (const r of rows) {
    const day = ymd(r.date), hours = await hoursToCover(r.classSectionId, day)
    if (hours !== null && hours <= 0) continue
    // a leave day cancelled by hand: he comes after all
    const off = await teacherOnLeave(teacherId, day) || (await prisma.teacherAbsence.count({ where: { teacherId, date: r.date, status: 'APPROVED', scope: 'FULL_DAY' } })) > 0
    if (off && await dropCover(r.id, by, 'إجازة · leave')) n++
  }
  return n
}

/** The families of that session were already told «another instructor» once. */
export async function familiesKnowOfCover(groupId: string, date: Date): Promise<boolean> {
  const before = await prisma.substituteAssignment.findMany({ where: { classSectionId: groupId, date, status: 'DECLINED' }, select: { id: true } })
  return before.length > 0 && (await prisma.auditLog.count({ where: { action: DROPPED, entityId: { in: before.map((b) => b.id) } } })) > 0
}
