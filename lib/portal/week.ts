/**
 * S637 «your child's week» (owner 9/12) — the engine: one child's week (attendance, homework sent / left, the session
 * report sent that week, the next session), a family's week, and the Friday 10:00 sending. The host allows only one daily
 * cron (08:00 Cairo), so the sending also runs from the badge poll (lib/notifications/badge-server.ts), 40 families at a
 * time, with a cursor in AppSetting `portal.weekly` (one message per family per week). X13: a parent with learning off
 * gets only the next session. Money is never in it. Pure parts in week-calc.ts. Server-only.
 */

import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { moreLine } from '@/lib/notifications/rhythm-rules'
import { dueFriday, weekLine, weekOf, worthSending, type ChildWeekLite } from './week-calc'

export interface ChildWeek extends ChildWeekLite {
  studentId: string
  media: boolean
  report: { id: string; date: string } | null
  next: { date: string; time: string; group: string } | null
  /** S2764: the average mark of the homework graded this week, Nova points + new badges, brain-gym days, one photo */
  mark: number | null
  nova: { points: number; badges: string[] } | null
  gym: { days: number; pct: number } | null
  photo: { url: string; caption: string | null } | null
}

const dayStart = (d: string) => new Date(`${d}T00:00:00Z`)
const dayAfter = (d: string) => new Date(dayStart(d).getTime() + 86_400_000)

export async function childWeek(studentId: string, firstName: string, friday: string, areas: { learning: boolean; media: boolean }): Promise<ChildWeek> {
  const { from, to } = weekOf(friday)
  const up = await import('@/lib/schedule/student-upcoming').then((m) => m.studentUpcomingSessions(studentId, { days: 14, limit: 1 })).catch(() => null)
  const n = up?.sessions[0]
  const next = n ? { date: n.date, time: n.time, group: n.group } : null
  const [records, groups] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { studentId }, attendanceDate: { gte: dayStart(from), lte: dayStart(to) } }, select: { status: true } }),
    prisma.studentEnrollment.findMany({ where: { studentId }, select: { classSectionId: true } }),
  ])
  const base = { studentId, firstName, sessions: records.length, attended: records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length, media: areas.media, next }
  if (!areas.learning) return { ...base, attended: 0, homeworkDone: 0, homeworkOpen: 0, learning: false, report: null, mark: null, nova: null, gym: null, photo: areas.media ? await photoOf(studentId, from, to) : null }
  const [done, hw, rep] = await Promise.all([
    prisma.assignmentSubmission.count({ where: { studentId, status: { not: 'DRAFT' }, submittedAt: { gte: dayStart(from), lt: dayAfter(to) } } }),
    import('@/lib/assignments/engine').then((m) => m.studentAssignments(studentId)).catch(() => []),
    prisma.sessionReport.findFirst({
      where: { classSectionId: { in: groups.map((g) => g.classSectionId) }, status: 'SENT', sentAt: { gte: dayStart(from), lt: dayAfter(to) }, students: { some: { studentId } } },
      orderBy: { sessionDate: 'desc' }, select: { id: true, sessionDate: true },
    }),
  ])
  const open = (hw as { items: { status: string }[] }[]).reduce((s, g) => s + g.items.filter((i) => i.status === 'TODO' || i.status === 'DRAFT' || i.status === 'RETURNED').length, 0)
  const [graded, points, wins, plays, photo] = await Promise.all([
    prisma.assignmentSubmission.findMany({ where: { studentId, status: 'GRADED', gradedAt: { gte: dayStart(from), lt: dayAfter(to) }, maxScore: { gt: 0 }, score: { not: null } }, select: { score: true, maxScore: true } }),
    prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null, day: { gte: from, lte: to } }, _sum: { xp: true } }),
    prisma.novaBadgeWin.findMany({ where: { studentId, createdAt: { gte: dayStart(from), lt: dayAfter(to) } }, select: { badgeId: true } }),
    prisma.dailyPlay.findMany({ where: { studentId, flag: null, day: { gte: from, lte: to } }, select: { day: true, correct: true } }),
    areas.media ? photoOf(studentId, from, to) : null,
  ])
  const { childCard, novaOn } = await import('@/lib/nova/engine'), on = await novaOn(), badges = on && wins.length ? await prisma.novaBadge.findMany({ where: { id: { in: wins.map((w) => w.badgeId) } }, select: { nameAr: true } }) : []
  // what the owner lets a family see of Nova (points / badges) is decided in one place
  const card = on && ((points._sum.xp ?? 0) > 0 || badges.length) ? await childCard(studentId, 'PARENT').catch(() => null) : null
  const nova = card ? { points: card.xp === null ? 0 : points._sum.xp ?? 0, badges: card.badges.length ? badges.map((b) => b.nameAr) : [] } : null
  const mark = graded.length ? Math.round(graded.reduce((t, g) => t + Math.min(1, (g.score ?? 0) / (g.maxScore ?? 1)), 0) / graded.length * 100) : null
  const gym = plays.length ? { days: new Set(plays.map((p) => p.day)).size, pct: Math.round((plays.filter((p) => p.correct).length / plays.length) * 100) } : null
  return { ...base, mark, nova: nova && (nova.points || nova.badges.length) ? nova : null, gym, photo, homeworkDone: done, homeworkOpen: open, learning: true, report: rep ? { id: rep.id, date: rep.sessionDate.toISOString().slice(0, 10) } : null }
}

/** The newest approved photo of the week the family may see (consent + tags checked by the album). */
async function photoOf(studentId: string, from: string, to: string) {
  const a = await import('@/lib/albums/engine').then((m) => m.familyAlbum(studentId)).catch(() => null)
  const p = a?.photos.find((x) => x.date >= from && x.date <= to && !x.video)
  return p?.url ? { url: p.url, caption: p.caption } : null
}
/** S2764: what waited in the bell this week instead of ringing. */
export async function gatheredOf(userId: string, friday: string) {
  const { rhythm } = await import('@/lib/notifications/rhythm'), r = await rhythm(), { from, to } = weekOf(friday)
  if (!r.on || !r.week.length) return []
  return prisma.notification.findMany({ where: { userId, type: { in: r.week }, createdAt: { gte: dayStart(from), lt: dayAfter(to) } }, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, title: true, titleAr: true, message: true, messageAr: true, type: true, relatedId: true } })
}

/** Every child of this parent / guardian (X13 areas applied). */
export async function familyWeek(userId: string, friday: string): Promise<ChildWeek[]> {
  const { getChildrenForGuardianUser } = await import('@/lib/academic/guardian')
  const { areasFor } = await import('@/lib/family/access')
  const kids = await getChildrenForGuardianUser(userId)
  return Promise.all(kids.map(async (k) => {
    const a = await areasFor(userId, k.id)
    return childWeek(k.id, k.firstName, friday, { learning: a.learning, media: a.media })
  }))
}

const cairoHour = () => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }).format(new Date()))
let lastRun = 0
const KEY = 'portal.weekly'
type State = { friday: string; cursor: string | null; done: boolean; sent: number }

/** Sends the due week's message to the next families (≤ `batch`). Never throws. */
export async function sendWeekly(opts: { batch?: number; force?: { today: string; hour: number } } = {}): Promise<{ friday: string | null; sent: number; done: boolean }> {
  try {
    if (!opts.force && Date.now() - lastRun < 60_000) return { friday: null, sent: 0, done: false }
    lastRun = Date.now()
    const friday = dueFriday(opts.force?.today ?? cairoToday(), opts.force?.hour ?? cairoHour())
    if (!friday) return { friday: null, sent: 0, done: false }
    const st = await getSetting<State | null>(KEY, null)
    const state: State = st && st.friday === friday ? st : { friday, cursor: null, done: false, sent: 0 }
    if (state.done) return { friday, sent: 0, done: true }
    const users = await prisma.user.findMany({
      where: { isActive: true, role: { in: ['PARENT', 'GUARDIAN'] }, ...(state.cursor ? { id: { gt: state.cursor } } : {}) },
      orderBy: { id: 'asc' }, take: opts.batch ?? 40, select: { id: true },
    })
    // claim the batch first (a second poll at the same moment continues after it)
    const next: State = { ...state, cursor: users.length ? users[users.length - 1].id : state.cursor, done: users.length < (opts.batch ?? 40) }
    await setSetting(KEY, next)
    let sent = 0
    const { notifyUsers } = await import('@/lib/notifications/events')
    for (const u of users) {
      const already = await prisma.notification.count({ where: { userId: u.id, type: 'WEEKLY_DIGEST', relatedId: friday } })
      if (already) continue
      const kids = await familyWeek(u.id, friday)
      if (!worthSending(kids)) continue
      const lines = kids.filter((k) => k.sessions > 0).map(weekLine)
      const more = moreLine((await gatheredOf(u.id, friday)).length)
      if (more) lines.push(more)
      const names = kids.filter((k) => k.sessions > 0).map((k) => k.firstName).join(' و')
      sent += await notifyUsers([u.id], 'WEEKLY_DIGEST', {
        title: `The week of ${names.replace(/ و/g, ' & ')}`, message: lines.map((l) => l.en).join(' '),
        titleAr: `أسبوع ${names}`, messageAr: lines.map((l) => l.ar).join(' '),
        relatedId: friday,
      })
    }
    if (sent) await setSetting(KEY, { ...next, sent: next.sent + sent })
    return { friday, sent, done: next.done }
  } catch (err) {
    console.error('[WEEKLY_DIGEST]', err)
    return { friday: null, sent: 0, done: false }
  }
}
