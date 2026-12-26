/** S2509 (2-هـ): what else a day off / a sudden closing means — the instructors, the partner, and the extra sessions of that day. Server only. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionDay } from '@/lib/dates/session-day'
import { cleanSlots, upcomingSessions } from '@/lib/groups/schedule-calendar'
import { groupExceptions } from '@/lib/groups/calendar-exceptions'
import { sessionClashes } from '@/lib/schedule/clash'
import { notifyMakeupSession } from '@/lib/notifications/session-events'
import { notifyUsers } from '@/lib/notifications/events'
import { partnerPrefs } from '@/lib/partners/settings'
import { tellGroupReaders } from '@/lib/partner-portal/notices'

const day = (d: string) => new Date(`${d}T00:00:00Z`), plus = (d: string, n: number) => new Date(day(d).getTime() + n * 86_400_000).toISOString().slice(0, 10)
export interface MovedExtra { group: string; from: string; to: string | null; time: string }

export async function dayOffExtras(campusId: string | null, days: string[], name: string): Promise<{ moved: MovedExtra[]; left: MovedExtra[] }> {
  const coming = days.filter((d) => d >= cairoToday()), moved: MovedExtra[] = [], left: MovedExtra[] = []
  if (!coming.length) return { moved, left }
  const groups = await prisma.classSection.findMany({
    where: { status: 'ACTIVE', isActive: true, levelId: { not: null }, ...(campusId && { campusId }) },
    select: { id: true, campusId: true, className: true, sectionName: true, scheduleSlots: true, campus: { select: { partnerId: true } }, subjectOfferings: { where: { teacherId: { not: null } }, orderBy: { createdAt: 'desc' }, take: 1, select: { teacher: { select: { userId: true } } } } },
  })
  const ex = await groupExceptions(groups, day(cairoToday()))
  const extras = await prisma.extraSession.findMany({ where: { classSectionId: { in: groups.map((g) => g.id) }, date: { in: coming.map(day) } } })
  const byTeacher = new Map<string, { label: string; days: string[] }[]>()
  for (const g of groups) {
    const label = `${g.className} ${g.sectionName}`.trim(), slots = cleanSlots(g.scheduleSlots), e = ex.get(g.id)
    // S2555: a group still meeting that day (online, another group's day off) hears nothing and moves nothing
    const meets = (d: string) => upcomingSessions({ slots, from: d, count: 1, maxDays: 1, holidays: e?.holidays, branchHolidays: e?.branchHolidays, onlineHolidays: e?.onlineHolidays, modeOverrides: e?.modeOverrides, periods: e?.periods }).length > 0
    const normal = coming.filter((d) => slots.some((s) => s.dayOfWeek === day(d).getUTCDay()) && !meets(d))
    const mine = extras.filter((x) => x.classSectionId === g.id && !meets(x.date.toISOString().slice(0, 10)))
    for (const x of mine) {
      const from = x.date.toISOString().slice(0, 10)
      let to: string | null = null
      // the same weekday and time, the first of the next four weeks that is free for everybody
      for (let w = 1; w <= 4 && !to; w++) {
        const d = plus(from, 7 * w)
        if (e && [...(e.holidays ?? [])].includes(d)) continue
        if (await prisma.extraSession.count({ where: { classSectionId: g.id, date: day(d) } })) continue
        if (slots.some((s) => s.dayOfWeek === day(d).getUTCDay() && s.time === x.time)) continue
        if (!(await sessionClashes(g.id, d, x.time)).length) to = d
      }
      if (!to) { left.push({ group: label, from, to: null, time: x.time }); continue }
      await prisma.extraSession.update({ where: { id: x.id }, data: { date: day(to) } })
      await notifyMakeupSession(g.id, to, x.time, name)
      moved.push({ group: label, from, to, time: x.time })
    }
    const off = [...new Set([...normal, ...mine.map((x) => x.date.toISOString().slice(0, 10))])].sort()
    if (!off.length) continue
    const uid = g.subjectOfferings[0]?.teacher?.userId
    if (uid) byTeacher.set(uid, [...(byTeacher.get(uid) ?? []), { label, days: off }])
    if (g.campus.partnerId) {
      const p = (await partnerPrefs(g.campus.partnerId)).notices
      await tellGroupReaders(g.campus.partnerId, g.id, 'TEAM_DAY_OFF', { title: `Day off: ${name}`, titleAr: `إجازة: ${name}`, message: `No ${label} session on ${off.map((d) => sessionDay(d, false)).join(', ')}. It moves to the next session day.`, messageAr: `مفيش حصة ${label} يوم ${off.map((d) => sessionDay(d, true)).join('، ')}. الحصة بتتنقل لميعادها الجاي.` }, p.whatsapp).catch((err) => console.error('[DAY_OFF_PARTNER]', err))
    }
  }
  // one message per instructor, all his groups in it
  for (const [uid, list] of byTeacher) {
    const line = (ar: boolean) => list.map((x) => `${x.label} (${x.days.map((d) => sessionDay(d, ar)).join(ar ? '، ' : ', ')})`).join(ar ? ' — ' : '; ')
    await notifyUsers([uid], 'TEAM_DAY_OFF', { title: `Day off: ${name}`, titleAr: `إجازة: ${name}`, message: `No session: ${line(false)}. The families are told.`, messageAr: `مفيش حصة: ${line(true)}. الأهالي اتبلّغوا.` })
  }
  return { moved, left }
}
