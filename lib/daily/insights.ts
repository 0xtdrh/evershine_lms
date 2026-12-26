/**
 * N2 (docs/design-N2.md): the monthly report (S1808 / S1821 / S1906 — the month in numbers, the two skills to work on next month,
 * and for a child who is not in a course: what a course gives him + the placement test link), the instructor's view of a group
 * (who played this week, the group's skills — no ranking of children), the streak reminder (S1945) and the 1st-of-month send.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { SKILL_NAMES, streakDays, type Skill } from './rules'
import { SKILL_BENEFIT, levelOfRating, monthNumbers } from './smart'
import { dailyOn, dailySettings, mayPlay, todayList } from './engine'

const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` }
}
export const lastMonth = (today = cairoToday()) => {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1)
  return d.toISOString().slice(0, 7)
}

/** the report of one child for a month (YYYY-MM); null while the module is off */
export async function monthlyReport(studentId: string, ym: string) {
  if (!(await dailyOn()) || !/^\d{4}-\d{2}$/.test(ym)) return null
  const { from, to } = monthRange(ym)
  const [plays, states, enrolled, st] = await Promise.all([
    prisma.dailyPlay.findMany({ where: { studentId, day: { gte: from, lte: to }, flag: null }, select: { day: true, skill: true, correct: true } }),
    prisma.dailySkillState.findMany({ where: { studentId }, select: { skill: true, rating: true, plays: true } }),
    prisma.studentEnrollment.count({ where: { studentId, status: 'ACTIVE' } }),
    prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true } }),
  ])
  const n = monthNumbers(plays, states)
  let test: { slug: string; titleAr: string; titleEn: string } | null = null
  if (!enrolled) {
    const { defaultTest } = await import('@/lib/tests/engine')
    const t = await defaultTest('TRACK' as never).catch(() => null)
    test = t ? { slug: t.slug, titleAr: t.titleAr, titleEn: t.titleEn } : null
  }
  return {
    ym, firstName: st?.firstName ?? '', ...n, enrolled: enrolled > 0,
    focusNames: n.focus.map((k) => SKILL_NAMES[k as Skill]),
    benefits: enrolled ? [] : n.best.map((k) => SKILL_BENEFIT[k as Skill]),
    test,
  }
}

/** the instructor's group: who played this week, streaks, the group's average level per skill (never children against each other) */
export async function groupView(groupId: string) {
  if (!(await dailyOn())) return null
  const s = await dailySettings()
  const today = cairoToday()
  const weekAgo = new Date(`${today}T00:00:00Z`); weekAgo.setUTCDate(weekAgo.getUTCDate() - 6)
  const from = weekAgo.toISOString().slice(0, 10)
  const en = await prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { studentId: true, student: { select: { firstName: true, lastName: true } } } })
  const ids = en.map((e) => e.studentId)
  const [plays, states] = await Promise.all([
    prisma.dailyPlay.findMany({ where: { studentId: { in: ids }, flag: null, day: { gte: new Date(Date.parse(`${today}T00:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10) } }, select: { studentId: true, day: true } }),
    prisma.dailySkillState.findMany({ where: { studentId: { in: ids } }, select: { skill: true, rating: true, plays: true } }),
  ])
  const children = en.map((e) => {
    const days = [...new Set(plays.filter((p) => p.studentId === e.studentId).map((p) => p.day))]
    return { id: e.studentId, name: `${e.student.firstName} ${e.student.lastName}`.trim(), week: days.filter((d) => d >= from).length, streak: streakDays(days, today, s.graceDaysPerWeek, s.days).days, last: days.sort().at(-1) ?? null }
  }).sort((a, b) => a.name.localeCompare(b.name, 'ar'))
  const skills = Object.keys(SKILL_NAMES).map((k) => {
    const xs = states.filter((x) => x.skill === k && x.plays > 0)
    return { skill: k, children: xs.length, level: xs.length ? Math.round((xs.reduce((a, x) => a + levelOfRating(x.rating, x.plays), 0) / xs.length) * 10) / 10 : 0 }
  })
  return { children, skills, playedThisWeek: children.filter((c) => c.week > 0).length, of: children.length, from, to: today }
}

/**
 * S1945: once a day after the set hour — children with a streak (≥ 2 days) who may play, have a game today and have not played
 * yet. Called from the badge poll (like the other sweeps); never inside quiet hours; one run a day (AppSetting daily.remindDay).
 */
export async function remindSweep(now = new Date()) {
  if (!(await dailyOn())) return 0
  const s = await dailySettings()
  if (!s.remind.on) return 0
  const today = cairoToday()
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }).format(now))
  if (hour < s.remind.hour) return 0
  const { playDay } = await import('./smart')
  if (!playDay(today, s.days)) return 0
  if ((await getSetting<string>('daily.remindDay', '')) === today) return 0
  const { isQuietNow } = await import('@/lib/quiet/engine')
  if (await isQuietNow(now)) return 0
  await setSetting('daily.remindDay', today)
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 21 * 86_400_000).toISOString().slice(0, 10)
  const recent = await prisma.dailyPlay.findMany({ where: { day: { gte: since }, flag: null }, select: { studentId: true, day: true } })
  const byChild = new Map<string, string[]>()
  for (const p of recent) byChild.set(p.studentId, [...(byChild.get(p.studentId) ?? []), p.day])
  const who: { id: string; days: number }[] = []
  for (const [id, days] of byChild) {
    if (days.includes(today)) continue
    const st = streakDays([...new Set(days)], today, s.graceDaysPerWeek, s.days)
    // NV18 (22/12): only a child who really has a game today (age / published games) — «the game is waiting» must be true
    if (st.days >= 2 && (await mayPlay(id, s)) && (await todayList(id, today, s)).today) who.push({ id, days: st.days })
  }
  if (!who.length) return 0
  const { notifyFamilies } = await import('@/lib/notifications/events')
  const daysOf = new Map(who.map((w) => [w.id, w.days]))
  return notifyFamilies(who.map((w) => w.id), 'DAILY_REMIND' as never, (c) => ({
    title: `${c.firstName}: ${daysOf.get(c.id)} days in a row — today's brain game is waiting 🧠`,
    titleAr: `${c.firstName}: ${arCount(daysOf.get(c.id) ?? 0, AR_NOUN.day)} ورا بعض — لعبة المخ بتاعة النهارده مستنياك 🧠`, // NV18: «يومين», not «2 أيام»
    message: 'A couple of minutes keeps the streak going.', messageAr: 'دقيقتين بس ويكمل العدّاد.', relatedId: c.id,
  }), { includeStudent: true }).catch(() => 0)
}

/** the 1st of the month (daily job): last month's report to the families of children who played in it */
export async function monthlySweep(today = cairoToday()) {
  if (!(await dailyOn())) return 0
  const s = await dailySettings()
  if (!s.monthlyReport || !today.endsWith('-01')) return 0
  const ym = lastMonth(today)
  if ((await getSetting<string>('daily.monthSent', '')) === ym) return 0
  await setSetting('daily.monthSent', ym)
  const { from, to } = monthRange(ym)
  const ids = [...new Set((await prisma.dailyPlay.findMany({ where: { day: { gte: from, lte: to }, flag: null }, select: { studentId: true }, distinct: ['studentId'] })).map((p) => p.studentId))]
  // S2764: a child in a group has the brain gym inside the month report of the group: one report a month, not two
  const inGroup = new Set((await prisma.studentEnrollment.findMany({ where: { studentId: { in: ids }, status: 'ACTIVE', classSection: { status: 'ACTIVE' } }, select: { studentId: true } })).map((e) => e.studentId))
  for (let i = ids.length - 1; i >= 0; i--) if (inGroup.has(ids[i])) ids.splice(i, 1)
  if (!ids.length) return 0
  const reports = new Map<string, Awaited<ReturnType<typeof monthlyReport>>>()
  for (const id of ids) reports.set(id, await monthlyReport(id, ym))
  const { notifyFamilies } = await import('@/lib/notifications/events')
  return notifyFamilies(ids, 'DAILY_MONTH' as never, (c) => {
    const r = reports.get(c.id)
    if (!r) return null
    const focusAr = r.focusNames.map((x) => x[1]).join(' و')
    const focusEn = r.focusNames.map((x) => x[0]).join(' and ')
    return {
      title: `${c.firstName}'s brain-gym month: ${r.days} days, ${r.pct}% right`,
      titleAr: `شهر ${c.firstName} في جيم المخ: ${r.days} يوم، ${r.pct}% صح`,
      message: `${focusEn ? `Next month we work on: ${focusEn}.` : ''}${r.test ? ' Try the free placement test to see which track fits.' : ''}`.trim() || 'Well done this month!',
      messageAr: `${focusAr ? `الشهر الجاي هنركز على: ${focusAr}.` : ''}${r.test ? ' جرّب اختبار تحديد المسار المجاني يعرّفك أنسب مسار.' : ''}`.trim() || 'برافو على الشهر ده!',
      relatedId: c.id,
    }
  }).catch(() => 0)
}

