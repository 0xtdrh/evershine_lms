/**
 * S2764 (server) — the team's side of «one message»: an instructor on Saturday (who needs him + what waits), and on the 2nd the month
 * of an instructor, a branch manager and a student. One run each (AppSetting), the daily job calls both. Never money of others.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { arCount } from '@/lib/i18n/plural'
import { notifyUsers } from './events'

const POINT = { one: 'نقطة', two: 'نقطتين', few: 'نقط' }
const lastYm = (today: string) => { const [y, m] = today.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7) }

export async function instructorWeek(force = false) {
  const today = cairoToday()
  if (!force && new Date(`${today}T12:00:00Z`).getUTCDay() !== 6) return { sent: 0 }
  if ((await getSetting<string>('rhythm.teacherWeek', '')) === today) return { sent: 0 }
  await setSetting('rhythm.teacherWeek', today)
  const { supportForTasks } = await import('@/lib/education/engine'), support = await supportForTasks()
  const teachers = await prisma.teacher.findMany({ where: { isActive: true, user: { isActive: true }, subjectOfferings: { some: { classSection: { status: 'ACTIVE', isActive: true } } } }, select: { userId: true, subjectOfferings: { where: { classSection: { status: 'ACTIVE' } }, select: { classSectionId: true } } } })
  let sent = 0
  for (const t of teachers) {
    const mine = support.filter((s) => s.teacherUserId === t.userId), grade = await prisma.assignmentSubmission.count({ where: { classSectionId: { in: t.subjectOfferings.map((o) => o.classSectionId) }, status: 'SUBMITTED' } })
    if (!mine.length && !grade) continue // nothing waits = no message
    const names = mine.slice(0, 4).map((s) => s.name.split(' ')[0]), more = mine.length - names.length
    sent += await notifyUsers([t.userId], 'TEACHER_WEEK', {
      title: 'Your week starts', titleAr: 'أسبوعك الجديد',
      message: [mine.length ? `Need you: ${names.join(', ')}${more > 0 ? ` +${more}` : ''}` : '', grade ? `${grade} homework to grade` : ''].filter(Boolean).join(' · '),
      messageAr: [mine.length ? `محتاجينك: ${names.join('، ')}${more > 0 ? ` و${more} كمان` : ''}` : '', grade ? `${arCount(grade, { one: 'واجب', two: 'واجبين', few: 'واجبات' })} مستني تصحيح` : ''].filter(Boolean).join(' · '),
      relatedId: today,
    })
  }
  return { sent }
}

export async function monthMessages(force = false) {
  const today = cairoToday(), ym = lastYm(today)
  if (!force && Number(today.slice(8)) < 2) return { sent: 0 }
  if ((await getSetting<string>('rhythm.month', '')) === ym) return { sent: 0 }
  await setSetting('rhythm.month', ym)
  let sent = 0
  const users = await prisma.user.findMany({ where: { isActive: true, role: { in: ['TEACHER', 'BRANCH_MANAGER'] } }, select: { id: true, role: true } })
  const { teamNumbers } = await import('@/lib/team/engine'), n = await teamNumbers(ym)
  for (const u of users) {
    const v = n.get(u.id)
    if (u.role === 'BRANCH_MANAGER') { sent += await notifyUsers([u.id], 'TEAM_MONTH', { title: `Your branch in ${ym}`, titleAr: `فرعك في ${ym}`, message: 'The numbers of the month are ready: students, income, attendance.', messageAr: 'أرقام الشهر جاهزة: الطلاب والدخل والحضور.', relatedId: 'BRANCH' }); continue }
    if (!v || (v.attendance == null && v.continuing == null)) continue
    const part = (k: string, en: string, ar: string): [string, string] | null => (v[k] == null ? null : [`${en} ${v[k]}%`, `${ar} ${v[k]}%`])
    const lines = [part('attendance', 'attendance', 'الحضور'), part('continuing', 'stay with you', 'بيكملوا معاك')].filter((x): x is [string, string] => !!x)
    sent += await notifyUsers([u.id], 'TEAM_MONTH', { title: `Your month ${ym}`, titleAr: `شهرك ${ym}`, message: `${lines.map((l) => l[0]).join(' · ')}. Your work and your pay are in your file.`, messageAr: `${lines.map((l) => l[1]).join(' · ')}. شغلك وأجرك في ملفك.`, relatedId: 'MINE' })
  }
  // the student: his journey this month (only who has a sign-in and did something)
  const points = await prisma.novaPoint.groupBy({ by: ['studentId'], where: { day: { gte: `${ym}-01`, lte: `${ym}-31` }, voidedAt: null, xp: { gt: 0 } }, _sum: { xp: true } })
  const kids = points.length ? await prisma.student.findMany({ where: { id: { in: points.map((p) => p.studentId) }, isActive: true, userId: { not: null } }, select: { id: true, userId: true } }) : []
  for (const k of kids) {
    const xp = points.find((p) => p.studentId === k.id)?._sum.xp ?? 0
    sent += await notifyUsers([k.userId], 'STUDENT_MONTH', { title: `Your month: ${xp} points 🚀`, titleAr: `شهرك: ${arCount(xp, POINT)} 🚀`, message: 'See how far your journey went.', messageAr: 'شوف رحلتك وصلت لفين.', relatedId: ym })
  }
  return { sent }
}
