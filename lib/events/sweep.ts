/**
 * Events batch 5 — messages nobody should forget, sent by themselves: the team the evening before (S1287), the families before the
 * show day, the rating an hour after the end (S1288), the weather of an event outside (S1283), and «make a second date» when many
 * wait (S1201). Each is claimed on its own row first, so two runs never send it twice. Pure rules: ./special-rules.ts.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { isQuietNow } from '@/lib/quiet/engine'
import { aboutGone, FULL, RATE_DAYS, endsAt, isPublicEvent, type Full } from './engine'
import { onDay, readForecast, secondDateDue, weatherAlerts, type DayWeather, type SpecialSettings } from './special-rules'
import { specialSettings } from './special-settings'

const DAY = 86_400_000
const tomorrowOf = (now: Date) => cairoToday(new Date(now.getTime() + DAY))
const teamOf = (e: Full) => [...new Set([e.managerUserId ?? e.createdById, ...e.team.map((t) => t.userId)])]
const notify = () => import('@/lib/notifications/events')

function cairoHour(d: Date) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d)
  const g = (t: string) => p.find((x) => x.type === t)!.value
  return { date: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) }
}

// ── the weather ─────────────────────────────────────────────────────────────

let forecast: { at: number; days: DayWeather[] } | null = null
/** Only coordinates leave the system: Hurghada, unless the host sets EVENT_WEATHER_LATLON («27.26,33.81»). */
async function getForecast(now: Date): Promise<DayWeather[]> {
  if (forecast && now.getTime() - forecast.at < 3 * 3_600_000) return forecast.days
  let days: DayWeather[] = []
  try {
    const [lat, lon] = (process.env.EVENT_WEATHER_LATLON || '27.26,33.81').split(',').map(Number)
    const url = process.env.EVENT_WEATHER_URL || `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`
    const r = await fetch(url, { headers: { 'User-Agent': 'events-weather-check/1.0' }, signal: AbortSignal.timeout(6000) })
    if (r.ok) days = readForecast(await r.json(), cairoHour)
  } catch (err) { console.warn('[EVENT_WEATHER]', err instanceof Error ? err.message : err) }
  // a failure is remembered too, so no page waits for it again and again
  forecast = { at: now.getTime(), days }
  return days
}
const ALERT_TEXT = { HEAT: ['very hot', 'حر شديد'], WIND: ['strong wind', 'هوا شديد'], RAIN: ['rain', 'مطر'] } as const
async function weather(events: Full[], s: SpecialSettings, now: Date) {
  const today = cairoToday(now), last = cairoToday(new Date(now.getTime() + 3 * DAY))
  const due = events.filter((e) => (e.kind === 'TRIP' || e.placeKind === 'OUTSIDE') && e.days.some((d) => d.date >= today && d.date <= last))
  if (!s.weather.on || !due.length) return 0
  const days = await getForecast(now)
  const { notifyUsers } = await notify()
  let told = 0
  for (const e of due) {
    const mine = days.filter((w) => w.date <= last && e.days.some((d) => d.date === w.date)).map((w) => ({ ...w, alerts: weatherAlerts(w, s.weather) }))
    if (!mine.length) continue
    const before = ((e.weather ?? {}) as { told?: string[] }).told ?? []
    const bad = mine.flatMap((w) => w.alerts.map((a) => ({ key: `${w.date}:${a}`, a, w })))
    const fresh = bad.filter((b) => !before.includes(b.key))
    await prisma.event.update({ where: { id: e.id }, data: { weather: { at: now.toISOString(), days: mine, told: [...new Set([...before, ...bad.map((b) => b.key)])] } as never } })
    if (!fresh.length) continue
    const line = (i: 0 | 1) => fresh.map((b) => `${b.w.date.slice(5)}: ${ALERT_TEXT[b.a][i]} (${b.w.maxC}° · ${b.w.windKmh} km/h)`).join(' · ')
    await notifyUsers(teamOf(e), 'EVENT_TEAM', { title: `Weather: ${e.titleEn}`, titleAr: `الجو: ${e.titleAr}`, message: `${line(0)}. Look at plan B.`, messageAr: `${line(1)}. راجعوا الخطة البديلة.`, relatedId: e.id })
    told++
  }
  return told
}

// ── the team, the evening before ────────────────────────────────────────────

async function brief(events: Full[], s: SpecialSettings, now: Date) {
  if (!s.brief.on || cairoHour(now).hour < s.brief.hour) return 0
  const tomorrow = tomorrowOf(now)
  const { notifyUsers } = await notify()
  let n = 0
  for (const e of events) {
    const day = e.days.find((d) => d.date === tomorrow && !d.briefedAt)
    if (!day || !(await prisma.eventDay.updateMany({ where: { id: day.id, briefedAt: null }, data: { briefedAt: now } })).count) continue
    const rows = await prisma.eventBooking.findMany({ where: { eventId: e.id, status: 'CONFIRMED' }, select: { invoiceId: true, attendees: { where: { kind: 'CHILD' }, select: { days: true } } } })
    const kids = rows.flatMap((b) => b.attendees).filter((a) => onDay(a.days, tomorrow)).length
    const [unpaid, helpers, campus] = await Promise.all([
      prisma.feeInvoice.count({ where: { id: { in: rows.map((b) => b.invoiceId).filter(Boolean) as string[] }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } } }),
      prisma.eventVolunteer.count({ where: { eventId: e.id, status: 'YES' } }),
      e.campusId ? prisma.campus.findUnique({ where: { id: e.campusId }, select: { name: true } }) : null,
    ])
    const online = e.placeKind === 'ONLINE', safety = ((e.safety as unknown[] | null) ?? []).length > 0 && !e.safetyDoneAt
    await notifyUsers(teamOf(e), 'EVENT_TEAM', {
      title: `Tomorrow ${day.start}: ${e.titleEn}`, titleAr: `بكرة ${day.start}: ${e.titleAr}`, relatedId: e.id,
      message: [campus?.name ?? e.address ?? (online && 'Online'), `Children: ${kids}`, helpers && `Volunteers: ${helpers}`, unpaid && `Not paid: ${unpaid}`, safety && 'The safety list is still open'].filter(Boolean).join(' · '),
      messageAr: [campus?.name ?? e.address ?? (online && 'أونلاين'), `عدد الأطفال: ${kids}`, helpers && `متطوعين: ${helpers}`, unpaid && `لسه مادفعوش: ${unpaid}`, safety && 'قائمة الأمان لسه ماخلصتش'].filter(Boolean).join(' · '),
    })
    n++
  }
  return n
}

// ── the families ────────────────────────────────────────────────────────────

/** The day before the show day the families are invited to see it. */
async function show(events: Full[], now: Date) {
  const tomorrow = tomorrowOf(now)
  const { notifyGuardian } = await notify()
  let n = 0
  for (const e of events) {
    const day = e.days.find((d) => d.date === tomorrow && d.isShow && !d.showToldAt)
    if (!day || !(await prisma.eventDay.updateMany({ where: { id: day.id, showToldAt: null }, data: { showToldAt: now } })).count) continue
    const rows = await prisma.eventBooking.findMany({ where: { eventId: e.id, status: 'CONFIRMED', guardianId: { not: null } }, select: { guardianId: true, attendees: { where: { kind: 'CHILD' }, select: { name: true, studentId: true } } } })
    for (const b of rows) {
      const kids = b.attendees.map((a) => a.name)
      if (kids.length && !(await aboutGone(b.attendees)) && (await notifyGuardian(b.guardianId!, 'EVENT_UPDATE', { title: `Tomorrow is the show: ${e.titleEn}`, titleAr: `بكرة يوم العرض: ${e.titleAr}`, message: `Come and see what ${kids.join(' and ')} made, ${day.start}–${day.end}.`, messageAr: `تعالوا شوفوا ${kids.join(' و')} ${kids.length > 1 ? 'عملوا' : 'عمل'} إيه، من ${day.start} لحد ${day.end}.`, relatedId: e.id }))) n++
    }
  }
  return n
}

/** An hour after the end, once, only families who came. */
async function ratings(now: Date) {
  const events = (await prisma.event.findMany({ where: { status: { in: ['PUBLISHED', 'DONE'] }, days: { some: { date: { gte: cairoToday(new Date(now.getTime() - 2 * DAY)) } } } }, include: { days: true } }))
    .filter((e) => { const end = endsAt(e).getTime(); return now.getTime() >= end + 3_600_000 && now.getTime() < end + RATE_DAYS * DAY })
  if (!events.length) return 0
  const { notifyGuardian } = await notify()
  const rows = await prisma.eventBooking.findMany({
    where: { eventId: { in: events.map((e) => e.id) }, status: 'CONFIRMED', rating: null, rateAskedAt: null, guardianId: { not: null }, attendees: { some: { checkins: { some: {} } } } },
    select: { id: true, eventId: true, guardianId: true, attendees: { where: { kind: 'CHILD' }, select: { studentId: true } } }, take: 300,
  })
  let n = 0
  for (const b of rows) {
    if (!(await prisma.eventBooking.updateMany({ where: { id: b.id, rateAskedAt: null }, data: { rateAskedAt: now } })).count) continue
    const e = events.find((x) => x.id === b.eventId)!
    if (await aboutGone(b.attendees)) continue
    if (await notifyGuardian(b.guardianId!, 'EVENT_UPDATE', { title: `How was it? ${e.titleEn}`, titleAr: `كانت إزاي؟ ${e.titleAr}`, message: 'One tap on the events page tells us.', messageAr: 'ضغطة واحدة من صفحة الفعاليات تقولنا.', relatedId: e.id })) n++
  }
  return n
}

// ── a second date ───────────────────────────────────────────────────────────

/** Many children wait for a full event → one task for its manager. */
async function second(events: Full[], s: SpecialSettings) {
  const open = events.filter(isPublicEvent)
  if (!open.length) return 0
  const ids = open.map((e) => e.id)
  const [waiting, again] = await Promise.all([
    prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId: { in: ids }, kind: 'CHILD', booking: { status: 'WAITING' } }, _count: { _all: true } }),
    prisma.event.findMany({ where: { repeatOf: { in: ids }, status: { not: 'CANCELLED' } }, select: { repeatOf: true } }),
  ])
  const { eventTask } = await import('./marketing')
  let n = 0
  for (const e of open) {
    const w = waiting.find((x) => x.eventId === e.id)?._count._all ?? 0
    if (!secondDateDue({ status: e.status, waiting: w, repeated: again.some((a) => a.repeatOf === e.id) }, s.secondAt)) continue
    if (await eventTask(e, `EVENT_SECOND:${e.id}`, `📅 أطفال مستنيين «${e.titleAr}»: ${w} — اعمل ميعاد تاني`, 'MANAGER', cairoToday())) n++
  }
  return n
}

/** Batch 4: the day after a partner's seats were kept they go to the families that wait. */
async function freeSeats(now: Date) {
  const rows = await prisma.eventPartner.findMany({ where: { holdUntil: { lt: cairoToday(now) }, event: { status: 'PUBLISHED', bookings: { some: { status: 'WAITING' } } } }, select: { event: { select: { id: true, createdById: true } } } })
  const { promoteWaiting } = await import('./engine')
  let n = 0
  for (const e of new Map(rows.map((r) => [r.event.id, r.event])).values()) n += await promoteWaiting(e.id, e.createdById)
  return n
}

let lastRun = 0
/** From the badge poll (10 min apart) and the daily job. The families' messages never go in the quiet hours. */
export async function crewSweep(now = new Date(), force = false) {
  if (!force && now.getTime() - lastRun < 600_000) return null
  lastRun = now.getTime()
  const s = await specialSettings()
  const events = (await prisma.event.findMany({ where: { status: 'PUBLISHED', days: { some: { date: { gte: cairoToday(now) } } } }, include: FULL })) as Full[]
  const part = async (name: string, f: () => Promise<number>) => f().catch((err) => { console.error(`[EVENT_SWEEP:${name}]`, err); return 0 })
  const done: Record<string, number> = {
    briefed: await part('brief', () => brief(events, s, now)), weather: await part('weather', () => weather(events, s, now)), second: await part('second', () => second(events, s)),
  }
  // a seat that moves tells its family, so it waits for the morning too
  if (await isQuietNow(now)) return done
  return { ...done, seats: await part('seats', () => freeSeats(now)), show: await part('show', () => show(events, now)), ratings: await part('ratings', () => ratings(now)) }
}
