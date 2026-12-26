/**
 * Events batch 5 — the account of an event (S1197: what came in, what it cost, the profit, the budget, who joined after it), the
 * expenses tied to it, the owner's report (S1289) and a second date (S1201). Pure rules: ./special-rules.ts.
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import { loadPlaces, type Places, type Who } from '@/lib/places/server'
import { EventsError, createEvent, dayLine, eventFor, eventIncome, isPublicEvent, publishEvent } from './engine'
import { eventGuestSchema } from './guest-rules'
import { sortDays, startsAt, teamPay, totalHours } from './rules'
import { accountOf, compareBy, dayPlanOf, shiftDays, sumEvents, type Account, type ReportEvent } from './special-rules'

const num = (v: unknown) => Number(v ?? 0)
const DAY = 86_400_000
/** «joined after the event» = a first group within this many days */
const JOIN_DAYS = 60

interface Costed { id: string; templateId: string | null; guest: unknown; budget: unknown; payPartnerId?: string | null; days: { date: string; start: string; end: string }[]; team: { payMode: string; payAmount: unknown }[] }
/** The one way to count an event's money: the event page, the guests' report and the owner's report all read it. */
export async function accountFor(e: Costed, came: number): Promise<Account> {
  const [income, linked, template, partners] = await Promise.all([
    eventIncome(e.id),
    prisma.expense.aggregate({ where: { eventId: e.id, isDeleted: false, isApproved: true }, _sum: { amount: true }, _count: { _all: true } }),
    e.templateId ? prisma.eventTemplate.findUnique({ where: { id: e.templateId }, select: { body: true } }) : null,
    import('./partners').then((m) => m.partnersBalance(e.id, e.payPartnerId)),
  ])
  const c = (template?.body as { costs?: unknown } | null)?.costs as { perChild?: { amount?: number }[]; fixed?: { amount?: number }[] } | null
  const sum = (l?: { amount?: number }[]) => (l ?? []).reduce((s, x) => s + num(x.amount), 0)
  const typed = eventGuestSchema.safeParse(e.guest ?? {})
  return accountOf({
    income, partners, expenses: num(linked._sum.amount), linked: linked._count._all, planned: c ? sum(c.perChild) * came + sum(c.fixed) : 0, typed: typed.success ? typed.data.cost ?? null : null,
    team: e.team.reduce((s, m) => s + teamPay({ payMode: m.payMode as never, payAmount: num(m.payAmount) }, { hours: totalHours(e.days), days: e.days.length, income }), 0),
    budget: e.budget == null ? null : num(e.budget),
  })
}

/** Children who came and started learning here within JOIN_DAYS after it (their first group ever). */
async function joinedAfter(rows: { id: string; days: { date: string; start: string }[] }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const came = rows.length ? await prisma.eventAttendee.findMany({ where: { eventId: { in: rows.map((r) => r.id) }, kind: 'CHILD', studentId: { not: null }, booking: { status: 'CONFIRMED' }, checkins: { some: {} } }, select: { eventId: true, studentId: true } }) : []
  if (!came.length) return out
  const first = new Map((await prisma.studentEnrollment.groupBy({ by: ['studentId'], where: { studentId: { in: [...new Set(came.map((c) => c.studentId!))] } }, _min: { createdAt: true } })).map((x) => [x.studentId, x._min.createdAt?.getTime()]))
  for (const r of rows) {
    const from = startsAt(sortDays(r.days)[0]).getTime()
    const kids = new Set(came.filter((c) => c.eventId === r.id).map((c) => c.studentId!))
    out.set(r.id, [...kids].filter((s) => { const at = first.get(s); return at != null && at >= from && at <= from + JOIN_DAYS * DAY }).length)
  }
  return out
}

function office(u: Who) {
  if (u.role === 'TEACHER' || !checkPermission(u.role as never, 'fees', 'read')) throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
}
export async function eventMoney(user: Who, id: string) {
  office(user)
  const e = await eventFor(user, id)
  const canLink = checkPermission(user.role as never, 'expenses', 'update')
  const p = await loadPlaces(user)
  const select = { id: true, title: true, amount: true, date: true, isApproved: true } as const
  const [came, joined, linked, pickable] = await Promise.all([
    prisma.eventAttendee.count({ where: { eventId: id, kind: 'CHILD', checkins: { some: {} } } }), joinedAfter([e]),
    prisma.expense.findMany({ where: { eventId: id, isDeleted: false }, select, orderBy: { date: 'desc' } }),
    canLink ? prisma.expense.findMany({ where: { isDeleted: false, eventId: null, date: { gte: new Date(Date.now() - 120 * DAY) }, ...(p.all ? {} : { campusId: { in: p.campusIds } }) }, select, orderBy: { date: 'desc' }, take: 60 }) : Promise.resolve([]),
  ])
  const rows = (l: typeof linked) => l.map((x) => ({ id: x.id, title: x.title, amount: num(x.amount), date: x.date, isApproved: x.isApproved }))
  return { ...(await accountFor(e, came)), came, joined: joined.get(id) ?? 0, joinDays: JOIN_DAYS, linked: rows(linked), pickable: rows(pickable), canLink, canBudget: checkPermission(user.role as never, 'events', 'approve') }
}

export async function linkEventExpense(user: Who, id: string, input: unknown) {
  const v = z.object({ expenseId: z.string().min(1).max(40), link: z.boolean() }).parse(input)
  await eventFor(user, id)
  if (!checkPermission(user.role as never, 'expenses', 'update')) throw new EventsError('FORBIDDEN', 'Finance people link expenses · المالية بس اللي تربط المصاريف', 403)
  const x = await prisma.expense.findFirst({ where: { id: v.expenseId, isDeleted: false }, select: { campusId: true, eventId: true } })
  const p = await loadPlaces(user)
  if (!x || (!p.all && !p.campusIds.includes(x.campusId))) throw new EventsError('NOT_FOUND', 'Expense not found · المصروف مش موجود', 404)
  if (v.link ? x.eventId && x.eventId !== id : x.eventId !== id) throw new EventsError('LINKED', 'It belongs to another event · المصروف ده على فعالية تانية', 409)
  await prisma.expense.update({ where: { id: v.expenseId }, data: { eventId: v.link ? id : null } })
  return eventMoney(user, id)
}
export async function setEventBudget(user: Who, id: string, input: unknown) {
  const v = z.object({ budget: z.number().min(0).max(100_000_000).nullable() }).parse(input)
  office(user)
  await eventFor(user, id)
  if (!checkPermission(user.role as never, 'events', 'approve')) throw new EventsError('FORBIDDEN', 'Managers set the budget · المسؤولين بس اللي يحددوا الميزانية', 403)
  await prisma.event.update({ where: { id }, data: { budget: v.budget } })
  return eventMoney(user, id)
}

// ── the report (S1289) ──────────────────────────────────────────────────────

/** Events whose first day is inside [from, to], the newest first. */
async function reportRows(places: Pick<Places, 'all' | 'campusIds'>, from: string, to: string) {
  const firstOf = (e: { days: { date: string; start: string }[] }) => sortDays(e.days)[0].date
  const events = (await prisma.event.findMany({
    where: { status: { in: ['PUBLISHED', 'DONE'] }, inviteOnly: false, days: { some: { date: { gte: from, lte: to } } }, ...(places.all ? {} : { OR: [{ campusId: null }, { campusId: { in: places.campusIds } }] }) },
    include: { days: true, team: true, host: { select: { name: true } } }, take: 400,
  })).filter((e) => firstOf(e) >= from && firstOf(e) <= to).sort((a, b) => firstOf(b).localeCompare(firstOf(a)))
  const eventId = { in: events.map((e) => e.id) }
  const [booked, came, rated, joined] = await Promise.all([
    prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED' } }, _count: { _all: true } }),
    prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId, kind: 'CHILD', checkins: { some: {} } }, _count: { _all: true } }),
    prisma.eventBooking.groupBy({ by: ['eventId'], where: { eventId, rating: { not: null } }, _avg: { rating: true } }),
    joinedAfter(events),
  ])
  const n = (l: { eventId: string; _count: { _all: number } }[], id: string) => l.find((x) => x.eventId === id)?._count._all ?? 0
  const out: (ReportEvent & { title: { en: string; ar: string }; date: string; host: string | null; costFrom: Account['costFrom'] })[] = []
  for (const e of events) {
    const a = await accountFor(e, n(came, e.id))
    const avg = rated.find((x) => x.eventId === e.id)?._avg.rating
    out.push({
      id: e.id, kind: e.kind, templateId: e.templateId, came: n(came, e.id), booked: n(booked, e.id), income: a.income, cost: a.cost, joined: joined.get(e.id) ?? 0, rating: avg == null ? null : Math.round(avg * 10) / 10,
      title: { en: e.titleEn, ar: e.titleAr }, date: firstOf(e), host: e.host?.name ?? null, costFrom: a.costFrom,
    })
  }
  return out
}

/** period = YYYY-MM or YYYY, beside the period before it. */
export async function eventsReport(user: Who, period: string) {
  office(user)
  if (!/^20\d{2}(-(0[1-9]|1[0-2]))?$/.test(period)) throw new EventsError('PERIOD', 'Choose a month or a year · اختار شهر أو سنة')
  const year = period.length === 4
  const [y, m] = period.split('-').map(Number)
  const before = year ? String(y - 1) : new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
  // dates are text: «-31» closes any month
  const span = (p: string): [string, string] => (year ? [`${p}-01-01`, `${p}-12-31`] : [`${p}-01`, `${p}-31`])
  const places = await loadPlaces(user)
  const rows = await reportRows(places, ...span(period))
  const old = await reportRows(places, ...span(before))
  const titles = new Map((await prisma.eventTemplate.findMany({ where: { id: { in: rows.map((r) => r.templateId).filter(Boolean) as string[] } }, select: { id: true, titleEn: true, titleAr: true } })).map((t) => [t.id, { en: t.titleEn, ar: t.titleAr }]))
  return {
    period, before, joinDays: JOIN_DAYS, total: sumEvents(rows), last: sumEvents(old),
    byKind: compareBy(rows, (r) => r.kind), byTemplate: compareBy(rows, (r) => r.templateId).map((x) => ({ ...x, title: titles.get(x.key) ?? { en: '—', ar: '—' } })),
    months: year ? Array.from({ length: 12 }, (_, i) => { const ym = `${period}-${String(i + 1).padStart(2, '0')}`; return { ym, ...sumEvents(rows.filter((r) => r.date.startsWith(ym))) } }) : [],
    events: rows,
  }
}
/** One tile of the owner's board: the last 90 days. */
export async function eventsTile(places: Pick<Places, 'all' | 'campusIds'>) {
  const today = cairoToday()
  return sumEvents(await reportRows(places, new Date(Date.parse(`${today}T12:00:00Z`) - 90 * DAY).toISOString().slice(0, 10), today))
}

// ── a second date (S1201) ───────────────────────────────────────────────────

/** A copy on a new day: everything but the bookings. The families who wait for the first date are told before anybody else. */
export async function secondDate(user: Who, id: string, input: unknown) {
  const v = z.object({ date: realDay(), tell: z.boolean().default(true) }).parse(input)
  const e = await eventFor(user, id)
  if (user.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  if (!isPublicEvent(e)) throw new EventsError('PRIVATE', 'A private event has no second date · الفعالية الخاصة مالهاش ميعاد تاني', 409)
  if (e.status === 'DRAFT') throw new EventsError('STATE', 'Publish the first date before · انشر الميعاد الأول قبل كده', 409)
  if (v.date <= cairoToday()) throw new EventsError('PAST', 'Choose a coming day · اختار يوم جاي')
  if (e.days.some((d) => d.date === v.date)) throw new EventsError('SAME', 'The first date is on this day · الميعاد الأول في اليوم ده', 409)
  const days = shiftDays(e.days, v.date)
  const made = await createEvent(user, {
    kind: e.kind, titleEn: e.titleEn, titleAr: e.titleAr, descriptionEn: e.descriptionEn, descriptionAr: e.descriptionAr, placeKind: e.placeKind, campusId: e.campusId, address: e.address, onlineUrl: e.onlineUrl || null,
    audience: e.audience, ageFrom: e.ageFrom, ageTo: e.ageTo, subjectId: e.subjectId, maxSeats: e.maxSeats, waitingList: e.waitingList, cancelHours: e.cancelHours, showPortal: e.showPortal, showWebsite: e.showWebsite,
    photoRule: e.photoRule, termsEn: e.termsEn, termsAr: e.termsAr, stamp: e.stamp, certificate: e.certificate, managerUserId: e.managerUserId, lang: e.lang, tickets: e.tickets, trip: e.trip, kit: e.kit,
    days: days.map((d) => { const plan = dayPlanOf(d.plan); return { date: d.date, start: d.start, end: d.end, note: d.note, isShow: d.isShow, ...(plan ? { plan } : {}) } }),
    prices: e.prices.map((p) => ({ who: p.who, group: p.group, refId: p.refId, amount: num(p.amount), labelEn: p.labelEn, labelAr: p.labelAr, unit: p.unit, packDays: p.packDays })),
    team: e.team.map((t) => ({ userId: t.userId, role: t.role, payMode: t.payMode, payAmount: num(t.payAmount) })),
  })
  // the words, photos and questions go on; the early offer belonged to the first date, and so did its typed cost
  const marketing = { ...((e.marketing ?? {}) as Record<string, unknown>) }, guest = { ...((e.guest ?? {}) as Record<string, unknown>) }
  delete marketing.earlyPct; delete marketing.earlyUntil; delete guest.cost
  await prisma.event.update({ where: { id: made.id }, data: {
    repeatOf: e.id, templateId: e.templateId, templateVer: e.templateVer, marketing: marketing as never, guest: guest as never, ...(e.plan ? { plan: e.plan } : {}), ...(e.safety ? { safety: e.safety } : {}),
  } })
  await publishEvent(user, made.id)
  await prisma.workTask.updateMany({ where: { sourceKey: `EVENT_SECOND:${e.id}`, status: { not: 'DONE' } }, data: { status: 'DONE', doneAt: new Date(), autoClosedAt: new Date() } })
  let told = 0
  if (v.tell) {
    const { notifyGuardian } = await import('@/lib/notifications/events')
    const { claimInvite } = await import('./invites')
    const waiting = await prisma.eventBooking.findMany({ where: { eventId: id, status: 'WAITING', guardianId: { not: null } }, select: { guardianId: true }, distinct: ['guardianId'] })
    for (const { guardianId } of waiting) {
      await claimInvite(made.id, guardianId!, null, 'WAITING', null) // the automatic invitations do not repeat it
      if (await notifyGuardian(guardianId!, 'EVENT_UPDATE', { title: `A second date: ${e.titleEn}`, titleAr: `ميعاد تاني: ${e.titleAr}`, message: `${dayLine({ days }, false)}. You are told first: book from the events page.`, messageAr: `${dayLine({ days }, true)}. إنتو أول ناس تعرف: احجزوا من صفحة الفعاليات.`, relatedId: made.id })) told++
    }
  }
  return { id: made.id, told }
}
