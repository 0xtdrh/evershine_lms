/**
 * Events batch 3 (owner 18/12, S1293 + S1280) — an event reaches the right child by itself: finished a level, the family may
 * leave, away for a month, on the waiting list, a birthday next month, «not continuing», a holiday or a cancelled session.
 * Nothing happens unless a real published event was ticked for that moment. One message per family and event for ever, at most
 * N in 7 days, never in the quiet hours. Pure rules: ./marketing-rules.ts.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { ALL_PLACES } from '@/lib/places/rules'
import { dayLine, familyEvents, firstDay, type Full } from './engine'
import { isQuietNow } from '@/lib/quiet/engine'
import { eventTask, marketingSettings } from './marketing'
import { MOMENT_NAME, MOMENTS, byImportance, inviteText, marketingOf, mayTell, type Moment } from './marketing-rules'

const DAY = 86_400_000
/** Families who said «no offers» (the stop link of our messages) get no event invitations either. */
export async function refused(guardianIds: string[]) {
  const no = new Set((await prisma.marketingConsent.findMany({ where: { status: 'NO' }, select: { contact: true } })).map((c) => c.contact))
  if (!no.size) return new Set<string>()
  const rows = await prisma.guardian.findMany({ where: { id: { in: guardianIds } }, select: { id: true, phoneNumber: true, user: { select: { email: true } } } })
  return new Set(rows.filter((g) => no.has(g.phoneNumber.replace(/[^\d+]/g, '')) || no.has((g.user?.email ?? '').trim().toLowerCase())).map((g) => g.id))
}
const SYSTEM = { id: 'system', role: 'SUPER_ADMIN' } as const
/** One run never sends more than this: the next one goes on. The hourly one is small (it runs while somebody opens his page). */
const PER_RUN = 150, PER_POLL = 20

/** How many invitations each family got in the last 7 days. */
export async function sentLast7(guardianIds: string[], now = new Date()) {
  const rows = await prisma.eventInvite.groupBy({ by: ['guardianId'], where: { guardianId: { in: guardianIds }, createdAt: { gte: new Date(now.getTime() - 7 * DAY) } }, _count: { _all: true } })
  return new Map(rows.map((r) => [r.guardianId, r._count._all]))
}
/** true = this family had no invitation to this event before (the row is the claim, so two runs never tell it twice). */
export async function claimInvite(eventId: string, guardianId: string, studentId: string | null, reason: Moment | 'NEW', discountPct: number | null) {
  try { await prisma.eventInvite.create({ data: { eventId, guardianId, studentId, reason, discountPct } }); return true } catch { return false }
}

interface Want { guardianId: string; studentId: string | null; moment: Moment }
/** Who is living this moment now. `studentId` null = any child of the family. */
async function wants(moment: Moment, e: Full, now: Date, cache: Map<string, Promise<Want[]>>): Promise<Want[]> {
  // the day-off moment depends on the event's own day; the others are the same for every event of the run
  const key = moment === 'DAY_OFF' ? `DAY_OFF:${e.id}` : moment
  if (!cache.has(key)) cache.set(key, find(moment, e, now))
  return cache.get(key)!
}
async function ofStudents(ids: string[], moment: Moment): Promise<Want[]> {
  const rows = await prisma.student.findMany({ where: { id: { in: [...new Set(ids)] }, isActive: true }, select: { id: true, guardians: { where: { isActive: true }, select: { id: true } } } })
  return rows.flatMap((s) => s.guardians.map((g) => ({ guardianId: g.id, studentId: s.id, moment })))
}
async function find(moment: Moment, e: Full, now: Date): Promise<Want[]> {
  const since = new Date(now.getTime() - 14 * DAY)
  switch (moment) {
    case 'LEVEL_DONE': {
      const r = await prisma.studentLevelResult.findMany({ where: { passed: true, computedAt: { gte: since } }, select: { studentEnrollment: { select: { studentId: true } } }, take: 1000 })
      return ofStudents(r.map((x) => x.studentEnrollment.studentId), moment)
    }
    case 'WAITING': return ofStudents((await prisma.waitingListEntry.findMany({ where: { status: 'WAITING' }, select: { studentId: true }, take: 2000 })).map((x) => x.studentId), moment)
    case 'NOT_CONTINUING': return ofStudents((await prisma.renewalRequest.findMany({ where: { status: 'NO', respondedAt: { gte: since } }, select: { studentId: true }, take: 1000 })).map((x) => x.studentId), moment)
    case 'BIRTHDAY': {
      const next = (Number(cairoToday(now).slice(5, 7)) % 12) + 1
      const r = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM Student WHERE isActive = 1 AND MONTH(dateOfBirth) = ${next} LIMIT 2000`
      return ofStudents(r.map((x) => x.id), moment)
    }
    case 'DAY_OFF': {
      const day = new Date(`${firstDay(e).date}T00:00:00Z`)
      const [holidays, cancelled] = await Promise.all([
        prisma.holiday.findMany({ where: { date: day }, select: { campusId: true, appliesTo: true } }),
        prisma.cancelledSession.findMany({ where: { date: day }, select: { classSectionId: true } }),
      ])
      // a holiday of some groups only is left to its own announcement
      const off = holidays.filter((h) => !h.appliesTo)
      const campuses = off.some((h) => !h.campusId) ? null : off.map((h) => h.campusId!)
      if (!off.length && !cancelled.length) return []
      const r = await prisma.studentEnrollment.findMany({
        where: { status: 'ACTIVE', OR: [...(off.length ? [campuses ? { classSection: { campusId: { in: campuses } } } : {}] : []), ...(cancelled.length ? [{ classSectionId: { in: cancelled.map((c) => c.classSectionId) } }] : [])] },
        select: { studentId: true }, take: 3000,
      })
      return ofStudents(r.map((x) => x.studentId), moment)
    }
    case 'AT_RISK': {
      const { familiesHealth } = await import('@/lib/crm/bodies-engine')
      return (await familiesHealth(SYSTEM, true, ALL_PLACES)).rows.map((r) => ({ guardianId: r.guardianId, studentId: null, moment }))
    }
    case 'WIN_BACK': {
      const { winBackList } = await import('@/lib/crm/bodies-engine')
      return (await winBackList(SYSTEM, ALL_PLACES)).map((r) => ({ guardianId: r.guardianId, studentId: null, moment }))
    }
  }
}

let lastSweep = 0
/** From the badge poll (hourly, never at night) and the daily job (in the morning). */
export async function inviteSweep(now = new Date(), force = false): Promise<{ sent: number }> {
  if (!force && (now.getTime() - lastSweep < 3_600_000 || (await isQuietNow(now)))) return { sent: 0 }
  lastSweep = now.getTime()
  const s = await marketingSettings()
  if (!MOMENTS.some((m) => s.rules[m])) return { sent: 0 }
  const events = ((await prisma.event.findMany({ where: { status: 'PUBLISHED', showPortal: true, inviteOnly: false, days: { some: { date: { gt: cairoToday(now) } } } }, include: { days: true, prices: true, team: true } })) as Full[])
    .filter((e) => firstDay(e).date > cairoToday(now)).map((e) => ({ e, m: marketingOf(e.marketing) })).map((x) => ({ ...x, moments: (x.m.moments ?? []).filter((k) => s.rules[k]) })).filter((x) => x.moments.length)
    .sort((a, b) => firstDay(a.e).date.localeCompare(firstDay(b.e).date))
  if (!events.length) return { sent: 0 }

  // every (family, event, moment) that could be told, the most important moment first
  const cache = new Map<string, Promise<Want[]>>()
  const all: (Want & { x: (typeof events)[number] })[] = []
  for (const x of events) for (const k of x.moments) for (const w of await wants(k, x.e, now, cache)) all.push({ ...w, x })
  all.sort((a, b) => byImportance(a.moment, b.moment))
  const families = [...new Set(all.map((w) => w.guardianId))]
  const eventIds = events.map((x) => x.e.id)
  const [last7, muted, told, booked] = await Promise.all([
    sentLast7(families, now), refused(families),
    prisma.eventInvite.findMany({ where: { eventId: { in: eventIds } }, select: { eventId: true, guardianId: true } }),
    prisma.eventBooking.findMany({ where: { eventId: { in: eventIds }, status: { not: 'CANCELLED' } }, select: { eventId: true, guardianId: true } }),
  ])
  const pair = (r: { eventId: string; guardianId: string | null }) => `${r.eventId}:${r.guardianId}`
  const toldSet = new Set(told.map(pair)), bookedSet = new Set(booked.map(pair))
  const fits = new Map<string, Awaited<ReturnType<typeof familyEvents>>['events']>()
  const done = new Set<string>()
  const risk = new Map<string, { e: Full; names: string[] }>()
  const most = force ? PER_RUN : PER_POLL
  let sent = 0, looked = 0
  for (const w of all) {
    if (sent >= most || looked >= most * 4) break
    const p = `${w.x.e.id}:${w.guardianId}`
    if (done.has(w.guardianId) || !mayTell({ muted: muted.has(w.guardianId), last7: last7.get(w.guardianId) ?? 0, max: s.weeklyMax, toldThis: toldSet.has(p), booked: bookedSet.has(p) })) continue
    if (!fits.has(w.guardianId)) { looked++; fits.set(w.guardianId, (await familyEvents(w.guardianId)).events) }
    const ev = fits.get(w.guardianId)!.find((v) => v.id === w.x.e.id)
    // it suits the child himself (age, audience) and a seat is really free
    if (!ev || ev.seatsLeft === 0) continue
    const kids = ev.children.filter((c) => c.studentId && (!w.studentId || c.studentId === w.studentId))
    const kid = kids.length && w.x.e.campusId ? await prisma.student.findFirst({ where: { id: { in: kids.map((c) => c.studentId!) }, campusId: w.x.e.campusId }, select: { id: true } }) : kids[0] && { id: kids[0].studentId! }
    if (!kid) continue
    const pct = w.moment === 'WIN_BACK' && ev.children.some((c) => c.price > 0) ? w.x.m.winBackPct || null : null
    if (!(await claimInvite(w.x.e.id, w.guardianId, kid.id, w.moment, pct))) continue
    done.add(w.guardianId)
    await notifyGuardianOnly(w.guardianId, kid.id, w.x.e, w.moment, pct ?? 0)
    sent++
    if (w.moment === 'AT_RISK') { const r = risk.get(w.x.e.id) ?? { e: w.x.e, names: [] }; r.names.push(kids.find((c) => c.studentId === kid.id)!.name); risk.set(w.x.e.id, r) }
  }
  // the desk calls the families that may leave: one task per event and day
  for (const { e, names } of risk.values()) await eventTask(e, `EVENT_CALL:${e.id}:${cairoToday(now)}`, `📞 كلّم العيلات واعزمهم — ${e.titleAr} (${names.slice(0, 5).join('، ')}${names.length > 5 ? ` +${names.length - 5}` : ''})`, 'SECRETARY', cairoToday(now))
  return { sent }
}

async function notifyGuardianOnly(guardianId: string, studentId: string, e: Full, moment: Moment | 'NEW', pct: number) {
  const child = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true } })
  const { notifyGuardian } = await import('@/lib/notifications/events')
  await notifyGuardian(guardianId, 'EVENT_INVITE', { ...inviteText(moment, child?.firstName ?? '', { titleEn: e.titleEn, titleAr: e.titleAr, whenEn: dayLine(e, false), whenAr: dayLine(e, true), pct }), relatedId: e.id })
    .catch((err) => console.warn('[EVENT_INVITE]', err))
}

/**
 * The manager's «tell the families»: which children may still be told (S1280: not told about this event before, under the week's
 * limit, no booking), each family once — the claim is taken here.
 */
export async function claimManual(eventId: string, studentIds: string[]) {
  const s = await marketingSettings()
  const rows = await prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, guardians: { where: { isActive: true }, select: { id: true } } } })
  const gids = [...new Set(rows.flatMap((r) => r.guardians.map((g) => g.id)))]
  const [last7, muted, told] = await Promise.all([sentLast7(gids), refused(gids), prisma.eventInvite.findMany({ where: { eventId, guardianId: { in: gids } }, select: { guardianId: true } })])
  const before = new Set(told.map((t) => t.guardianId))
  const ok = new Set(gids.filter((g) => mayTell({ muted: muted.has(g), last7: last7.get(g) ?? 0, max: s.weeklyMax, toldThis: before.has(g), booked: false })))
  const tell = rows.filter((r) => r.guardians.length && r.guardians.every((g) => ok.has(g.id)))
  await prisma.eventInvite.createMany({ data: [...new Map(tell.flatMap((r) => r.guardians.map((g) => [g.id, { eventId, guardianId: g.id, studentId: r.id, reason: 'NEW' }] as const))).values()], skipDuplicates: true })
  return { ids: tell.map((r) => r.id), skipped: rows.length - tell.length }
}

/** The invitations sent for an event, for the marketing tab. */
export const momentLabel = (reason: string) => (reason === 'NEW' ? { en: 'All the fitting families', ar: 'كل العيلات المناسبة' } : MOMENT_NAME[reason as Moment] ?? { en: reason, ar: reason })
