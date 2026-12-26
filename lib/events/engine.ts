/**
 * Events batch 1 (owner 18/12, docs/plan-events.md) — the engine: events (create / edit / publish / cancel), booking by a
 * family / guest (through the event's form) / the desk, money (one invoice per booking, wallet, refunds to the wallet),
 * the waiting list, the door (ticket QR, check-in, pickup code), and closing (stamp, certificate, team pay).
 * Pure rules: ./rules.ts. Every booker ends up with a family account (forms AUTO_FAMILY / the desk makes one), so a paid
 * booking always has a real student to bill, like a course booking.
 */
import { randomInt } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { cairoToday } from '@/lib/dates/cairo'
import type { FamilyPerson } from '@/lib/accounts/engine'
import { allowsCampus, loadPlaces, type Who } from '@/lib/places/server'
import {
  ageFits, ageOn, audienceFits, bookingOpen, code, eventInputSchema, familyMayCancel, normalizeTicket, pickPrice, seatsLeft,
  slugify, sortDays, startsAt, teamPay, totalHours, type Audience, type BookingSource, type EventInput, type EventStatus, type PriceWho,
} from './rules'
import { cut, marketingOf, seatsLine } from './marketing-rules'
import { inPartnerSeats, partnerOfChannel } from './partner-rules'
import { holdsOf, limitFor } from './partner-seats'
import {
  bestCut, cleanDays, dayPlanOf, daysOf, familyFits, hostBalance, kitOf, onDay, perDay, picksDays, quoteFor, ticketsOf, tripOf, type Shipping, type UnitLine,
} from './special-rules'

export class EventsError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}
const notFound = () => new EventsError('NOT_FOUND', 'Event not found · الفعالية مش موجودة', 404)
/** tickets / pickup codes are keys: crypto random, never Math.random */
const safeRnd = () => randomInt(0, 2 ** 30) / 2 ** 30
const r2 = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => Number(v ?? 0)

/** A private event (a birthday, a company's day) is never marketed: no posts, invitations, help answer or «now» strip. */
export const isPublicEvent = (e: { inviteOnly: boolean; host?: unknown }) => !e.inviteOnly && !e.host
export const FULL = { days: { orderBy: { date: 'asc' as const } }, prices: { orderBy: { sort: 'asc' as const } }, team: true, host: { select: { id: true, kind: true } } }
export type Full = NonNullable<Awaited<ReturnType<typeof rawEvent>>>
const rawEvent = (id: string) => prisma.event.findUnique({ where: { id }, include: FULL })
export const rawEventFor = rawEvent
export const firstDay = (e: Full) => sortDays(e.days)[0]
export const lastDay = (e: Full) => sortDays(e.days)[e.days.length - 1]

// ── who sees what ───────────────────────────────────────────────────────────

/** Staff see events of their places (online / outside events = everybody with the permission); an instructor only the
 *  events they are on the team of. */
async function visible(user: Who, e: { campusId: string | null; team?: { userId: string }[]; managerUserId?: string | null }) {
  if (user.role === 'TEACHER') return !!e.team?.some((t) => t.userId === user.id) || e.managerUserId === user.id
  if (!e.campusId) return true
  return allowsCampus(await loadPlaces(user), e.campusId)
}

export async function eventFor(user: Who, id: string): Promise<Full> {
  const e = await rawEvent(id)
  if (!e || !(await visible(user, e))) throw notFound()
  return e
}

// ── create / edit ───────────────────────────────────────────────────────────

function eventData(v: EventInput) {
  return {
    kind: v.kind, titleEn: v.titleEn, titleAr: v.titleAr, descriptionEn: v.descriptionEn || null, descriptionAr: v.descriptionAr || null,
    placeKind: v.placeKind, campusId: v.placeKind === 'BRANCH' || v.placeKind === 'PARTNER' ? v.campusId ?? null : null,
    address: v.placeKind === 'OUTSIDE' ? v.address || null : null, onlineUrl: v.placeKind === 'ONLINE' ? v.onlineUrl || null : null, ...(v.showLiveUrl !== undefined ? { showLiveUrl: v.showLiveUrl || null } : {}),
    audience: v.audience, ageFrom: v.ageFrom ?? null, ageTo: v.ageTo ?? null, subjectId: v.subjectId || null, maxSeats: v.maxSeats ?? null,
    waitingList: v.waitingList, cancelHours: v.cancelHours, showPortal: v.showPortal, showWebsite: v.showWebsite, photoRule: v.photoRule,
    termsEn: v.termsEn || null, termsAr: v.termsAr || null, stamp: v.stamp, certificate: v.certificate, managerUserId: v.managerUserId || null,
    ...(v.guest ? { guest: v.guest } : {}), lang: v.lang,
    ...(v.tickets !== undefined ? { tickets: v.tickets ?? Prisma.DbNull } : {}), ...(v.trip !== undefined ? { trip: v.trip ?? Prisma.DbNull } : {}),
    ...(v.kit !== undefined ? { kit: v.kit ?? Prisma.DbNull } : {}), ...(v.budget !== undefined ? { budget: v.budget ?? null } : {}),
  }
}
const dayRow = (d: EventInput['days'][number]) => ({ start: d.start, end: d.end, note: d.note || null, isShow: d.isShow, ...(d.plan !== undefined ? { plan: d.plan ? (d.plan as Prisma.InputJsonValue) : Prisma.DbNull } : {}) })

async function checkPlace(user: Who, v: EventInput) {
  if (!v.campusId) {
    if (user.role !== 'SUPER_ADMIN' && !(await loadPlaces(user)).all && (v.placeKind === 'BRANCH' || v.placeKind === 'PARTNER')) throw new EventsError('PLACE', 'Choose a place · اختار مكان')
    return
  }
  const c = await prisma.campus.findUnique({ where: { id: v.campusId }, select: { kind: true } })
  if (!c) throw new EventsError('PLACE', 'Place not found · المكان مش موجود')
  if (!allowsCampus(await loadPlaces(user), v.campusId)) throw new EventsError('PLACE', 'This place is not yours · المكان ده مش من أماكنك', 403)
}

/** hunt 18/12: the team and the manager are active staff accounts (never a parent / student account, never a made-up id). */
async function checkPeople(v: EventInput) {
  const ids = [...new Set([...v.team.map((t) => t.userId), ...(v.managerUserId ? [v.managerUserId] : [])])]
  if (!ids.length) return
  const ok = await prisma.user.count({ where: { id: { in: ids }, isActive: true, role: { notIn: ['PARENT', 'GUARDIAN', 'STUDENT'] as never } } })
  if (ok !== ids.length) throw new EventsError('PEOPLE', 'Choose the team from the staff list · اختار الفريق من قايمة الموظفين')
}

const priceRows = (v: EventInput) => v.prices.map((p, i) => ({ who: p.who, group: p.group, refId: p.refId || null, amount: p.amount, labelEn: p.labelEn || null, labelAr: p.labelAr || null, unit: p.unit, packDays: p.unit === 'PACK' ? p.packDays ?? null : null, sort: i }))
const teamRows = (v: EventInput) => {
  const seen = new Set<string>()
  return v.team.filter((t) => !seen.has(t.userId) && seen.add(t.userId)).map((t) => ({ userId: t.userId, role: t.role, payMode: t.payMode, payAmount: t.payAmount }))
}

export async function createEvent(user: Who, input: unknown) {
  const v = eventInputSchema.parse(input)
  await checkPlace(user, v)
  await checkPeople(v)
  const taken = new Set((await prisma.event.findMany({ select: { slug: true } })).map((x) => x.slug))
  const e = await prisma.event.create({
    data: {
      ...eventData(v), slug: slugify(v.titleEn, (s) => taken.has(s)), createdById: user.id,
      days: { create: v.days.map((d) => ({ date: d.date, ...dayRow(d) })) },
      prices: { create: priceRows(v) }, team: { create: teamRows(v) },
    },
    select: { id: true, slug: true },
  })
  return e
}

/** Edit: a day that already has check-ins stays; prices change for new bookings only (a booking keeps its amounts). */
export async function updateEvent(user: Who, id: string, input: unknown) {
  // hunt 18/12: an instructor runs the day (door, attendance, run sheet) but never edits the event — his screen has no pay,
  // so his save would zero the team's pay, and he could change prices / the team / the place
  if (user.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'Instructors do not edit events · المدرّب مابيعدّلش الفعالية', 403)
  const e = await eventFor(user, id)
  if (e.status === 'CANCELLED' || e.status === 'DONE') throw new EventsError('ENDED', 'This event is closed · الفعالية دي اتقفلت', 409)
  const v = eventInputSchema.parse(input)
  // a private event has one price, its host's: the guests pay nothing
  if (e.host) v.prices = []
  await checkPlace(user, v)
  await checkPeople(v)
  const keep = new Set(v.days.map((d) => d.date))
  const used = await prisma.eventCheckin.findMany({ where: { day: { eventId: id } }, select: { day: { select: { date: true } } }, distinct: ['dayId'] })
  const lost = used.map((u) => u.day.date).filter((d) => !keep.has(d))
  if (lost.length) throw new EventsError('DAY_USED', `A day with attendance cannot be removed (${lost.join(', ')}) · يوم عليه حضور مايتشالش`, 409)
  // batch 5: a day a family chose and paid for is not taken from it silently
  const picked = await prisma.eventAttendee.findMany({ where: { eventId: id, days: { not: Prisma.DbNull }, booking: { status: { not: 'CANCELLED' } } }, select: { name: true, days: true } })
  const gone = picked.filter((a) => daysOf(a.days)?.some((d) => !keep.has(d)))
  if (gone.length) throw new EventsError('DAY_USED', `A day chosen by ${gone.length} child(ren) cannot be removed (${gone.slice(0, 3).map((g) => g.name).join(', ')}) · يوم مختاره ${gone.length} طفل مايتشالش`, 409)
  if (v.maxSeats != null) {
    const taken = await takenSeats(prisma, id)
    if (v.maxSeats < taken) throw new EventsError('SEATS', `${taken} children have seats already · فيه ${taken} طفل حاجزين بالفعل`, 409)
  }
  await prisma.$transaction(async (tx) => {
    await tx.event.update({ where: { id }, data: { ...eventData(v), ...(e.host ? { showPortal: false, showWebsite: false } : {}) } })
    await tx.eventDay.deleteMany({ where: { eventId: id, date: { notIn: [...keep] } } })
    for (const d of v.days) await tx.eventDay.upsert({ where: { eventId_date: { eventId: id, date: d.date } }, create: { eventId: id, date: d.date, ...dayRow(d) }, update: dayRow(d) })
    await tx.eventPrice.deleteMany({ where: { eventId: id } })
    if (v.prices.length) await tx.eventPrice.createMany({ data: priceRows(v).map((p) => ({ ...p, eventId: id })) })
    await tx.eventTeamMember.deleteMany({ where: { eventId: id, userId: { notIn: teamRows(v).map((t) => t.userId) } } })
    for (const t of teamRows(v)) await tx.eventTeamMember.upsert({ where: { eventId_userId: { eventId: id, userId: t.userId } }, create: { ...t, eventId: id }, update: { role: t.role, payMode: t.payMode, payAmount: t.payAmount } })
  })
  if (e.status === 'PUBLISHED') {
    await promoteWaiting(id, user.id)
    await syncForm(user, id).catch((err) => console.warn('[EVENT_FORM]', err))
    if (!e.host) await (await import('./marketing')).syncPosts(id, user.id).catch((err) => console.warn('[EVENT_POSTS]', err))
  }
  return { id }
}

/** Publish: the booking form (public link) is made the first time. */
export async function publishEvent(user: Who, id: string) {
  const e = await eventFor(user, id)
  if (e.status !== 'DRAFT') throw new EventsError('STATE', 'Only a draft can be published · المسودة بس اللي تتنشر', 409)
  if (lastDay(e).date < cairoToday()) throw new EventsError('PAST', 'The event days have passed · أيام الفعالية فاتت', 409)
  const formId = e.formId ?? (await makeBookingForm(user, e))
  await prisma.event.update({ where: { id }, data: { status: 'PUBLISHED', formId } })
  // batch 3: the posting tasks (S1271), the links of the channels (S1270) and the help-page answer (S1297); never stops the publishing
  if (!e.host) await (await import('./marketing')).afterPublish(user, id).catch((err) => console.warn('[EVENT_MARKETING]', err))
  return { id, slug: e.slug }
}

/**
 * Batch 5: the questions an event needs by its kind (camp days, a trip's permission, the address of the box). They follow the
 * event when it is edited; every other question of the form stays as the team wrote it.
 */
const OWN_FIELDS = ['days', 'permission', 'emergency', 'address', 'sponsor']
function ownFields(e: Full, sponsors: string[]) {
  const trip = tripOf(e), kit = kitOf(e), days = sortDays(e.days)
  const name = (d: string, ar: boolean) => new Date(`${d}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
  return [
    ...(picksDays(unitLines(e), days.length) && days.length <= 40 ? [{ id: 'days', type: 'MULTI', labelEn: 'Which days?', labelAr: 'أنهي أيام؟', helpEn: 'Leave it empty for the whole event', helpAr: 'سيبها فاضية لو جايين كل الأيام', required: false, step: 1, options: days.map((d) => ({ id: d.date, labelEn: `${name(d.date, false)} ${d.start}`, labelAr: `${name(d.date, true)} ${d.start}` })) }] : []),
    ...(trip?.permission ? [
      { id: 'permission', type: 'CONSENT', labelEn: 'I am the parent and I allow my child to go on this trip with TechNova', labelAr: 'أنا ولي الأمر وبوافق إن ابني/بنتي يطلع الرحلة دي مع TechNova', required: true, step: 1 },
      { id: 'emergency', type: 'PHONE', labelEn: 'A number to call in an emergency', labelAr: 'رقم نكلّمه في الطوارئ', required: true, step: 1 },
    ] : []),
    ...(kit ? [{ id: 'address', type: 'LONG_TEXT', labelEn: 'The address for the tools box', labelAr: 'العنوان اللي هنبعت عليه شنطة الأدوات', required: true, step: 1 }] : []),
    // S1245: asked apart from everything else, never ticked for the family
    ...(sponsors.length ? [{ id: 'sponsor', type: 'CONSENT', labelEn: `The sponsor (${sponsors.join(', ')}) may contact me about its offers`, labelAr: `الراعي (${sponsors.join('، ')}) ممكن يتواصل معايا بخصوص عروضه`, required: false, step: 1 }] : []),
  ]
}
/** The sponsors that ask the families for a contact. */
export async function sponsorsAsking(eventId: string) {
  const ids = (await prisma.eventPartner.findMany({ where: { eventId, askContact: true }, select: { partnerId: true } })).map((r) => r.partnerId)
  return ids.length ? (await prisma.partner.findMany({ where: { id: { in: ids } }, select: { name: true }, orderBy: { name: 'asc' } })).map((p) => p.name) : []
}
/** The published form gets the event's new questions (only when they changed). */
export async function syncForm(user: Who, id: string) {
  const e = await rawEvent(id)
  const f = e?.formId ? await prisma.formDef.findUnique({ where: { id: e.formId } }) : null
  if (!e || !f) return
  const now = f.fields as { id: string }[]
  const mine = ownFields(e, await sponsorsAsking(id))
  const isOwn = (x: { id: string }) => OWN_FIELDS.includes(x.id)
  const shape = (xs: { id: string }[]) => JSON.stringify(xs.filter(isOwn).map((x) => [x.id, x.id === 'sponsor' ? (x as { labelAr?: string }).labelAr : '', ((x as { options?: { id: string; labelAr: string }[] }).options ?? []).map((y) => [y.id, y.labelAr])]))
  if (shape(now) === shape(mine)) return
  const { updateForm, publishForm } = await import('@/lib/forms/engine')
  await updateForm(user, f.id, { titleEn: f.titleEn, titleAr: f.titleAr, introEn: f.introEn, introAr: f.introAr, fields: [...now.filter((x) => !isOwn(x)), ...mine], settings: f.settings, actions: f.actions } as never)
  if (f.status === 'PUBLISHED') await publishForm(user, f.id)
}

/** The event's booking form (forms system, goal EVENT): contact, children, adults, the terms / photos boxes; action BOOK_EVENT. */
async function makeBookingForm(user: Who, e: Full): Promise<string | null> {
  try {
    const { createForm, publishForm } = await import('@/lib/forms/engine')
    const terms = e.photoRule === 'TERMS' || !!(e.termsAr || e.termsEn)
    const fields = [
      { id: 'contact', type: 'CONTACT', labelEn: 'Parent', labelAr: 'ولي الأمر', required: true, step: 1 },
      { id: 'children', type: 'CHILDREN', labelEn: 'Children coming', labelAr: 'الأطفال اللي جايين', required: true, step: 1, maxItems: 6 },
      { id: 'adults', type: 'NUMBER', labelEn: 'Adults coming with them', labelAr: 'كام واحد كبير جاي معاهم', required: false, step: 1, min: 0, max: 6 },
      ...ownFields(e, await sponsorsAsking(e.id)),
      ...(terms ? [{ id: 'terms', type: 'CONSENT', labelEn: e.termsEn || 'I agree to the event terms (photos included)', labelAr: e.termsAr || 'موافق على شروط الفعالية (والتصوير منها)', required: true, step: 1, link: `/e/${e.slug}#terms` }] : []),
      ...(e.photoRule === 'ASK' ? [{ id: 'photos', type: 'CONSENT', labelEn: 'Photos of my child may be used (album / our pages)', labelAr: 'موافق على تصوير ابني/بنتي واستخدام الصور (الألبوم / صفحاتنا)', required: false, step: 1 }] : []),
    ]
    const f = await createForm(user, {
      titleEn: `Booking: ${e.titleEn}`, titleAr: `حجز: ${e.titleAr}`, introEn: null, introAr: null, campusId: e.campusId,
      fields, settings: { goal: 'EVENT', account: 'AUTO_FAMILY', link: { kind: 'EVENT', id: e.id }, thanksEn: 'Your booking is in. The ticket is below.', thanksAr: 'الحجز وصل. التذكرة تحت.' },
      actions: [{ kind: 'BOOK_EVENT' }],
    } as never)
    await publishForm(user, f.id)
    return f.id
  } catch (err) {
    console.error('[EVENT_FORM]', err)
    return null
  }
}

export async function cancelEvent(user: Who, id: string, reason: string) {
  const e = await eventFor(user, id)
  if (e.status === 'CANCELLED' || e.status === 'DONE') throw new EventsError('STATE', 'Already closed · اتقفلت قبل كده', 409)
  await prisma.event.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason.slice(0, 300) || null } })
  await (await import('./marketing')).stopMarketing(id, true).catch((err) => console.warn('[EVENT_MARKETING]', err))
  const open = await prisma.eventBooking.findMany({ where: { eventId: id, status: { not: 'CANCELLED' } }, select: { id: true } })
  let refunded = 0
  for (const b of open) refunded += (await cancelBookingRow(b.id, user.id, { system: true, why: 'EVENT_CANCELLED' })).refunded
  // batch 5: what a private event's family paid goes back to its wallet; a body's balance then shows what we owe it
  if (e.host) refunded += await (await import('./private')).refundHost(id, user.id).catch((err) => { console.error('[EVENT_HOST_REFUND]', err); return 0 })
  return { cancelled: open.length, refunded: r2(refunded) }
}

// ── seats and prices ────────────────────────────────────────────────────────

type Db = Pick<typeof prisma, 'eventAttendee'>
const seated = (db: Db, eventId: string) => db.eventAttendee.findMany({ where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED' } }, select: { days: true } })
/** Seats used on the fullest day (a child of a whole event is there every day). */
export async function takenSeats(db: Db, eventId: string) {
  const rows = await seated(db, eventId)
  const dates = [...new Set(rows.flatMap((r) => daysOf(r.days) ?? []))]
  return dates.length ? Math.max(...Object.values(perDay(dates, rows))) : rows.length
}
/** Batch 5: what is left of each day; `left` = null no limit, 0 = not one day has a seat (or the whole event when days are not chosen). */
export async function seatsOf(e: Full, partnerId: string | null = null) {
  const byDay = perDay(sortDays(e.days).map((d) => d.date), await seated(prisma, e.id))
  const used = Object.values(byDay)
  // batch 4: the seats kept for (other) partners are not shown as free
  const max = await limitFor(prisma, e, partnerId)
  const left = seatsLeft(max, picksDays(unitLines(e), e.days.length) ? Math.min(...used) : Math.max(0, ...used))
  return { left, byDay: Object.fromEntries(Object.entries(byDay).map(([d, n]) => [d, seatsLeft(max, n)])) }
}
/** Seats a family with no partner link can still take (the «now» strip, the posts, the public line). */
export const leftOf = async (e: { id: string; maxSeats: number | null }, partnerId: string | null = null) => seatsLeft(await limitFor(prisma, e, partnerId), await takenSeats(prisma, e.id))

interface Person { memberId?: string | null; studentId?: string | null; name: string; birthDate?: string | null; days?: string[] | null }

/** What the price rules need to know about a child / the family. */
async function factsOf(guardian: { id: string; partnerId?: string | null } | null, p: Person | null) {
  const partnerIds = guardian?.partnerId ? [guardian.partnerId] : []
  const familyActive = guardian ? await prisma.studentEnrollment.count({ where: { status: 'ACTIVE', student: { guardians: { some: { id: guardian.id } } } } }) : 0
  if (!p?.studentId) return { ours: false, family: familyActive > 0, subjectIds: [] as string[], partnerIds }
  const [enr, st] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { studentId: p.studentId, status: 'ACTIVE' }, select: { classSection: { select: { level: { select: { subjectId: true } }, campus: { select: { partnerId: true } } } } } }),
    prisma.student.findUnique({ where: { id: p.studentId }, select: { campus: { select: { partnerId: true } } } }),
  ])
  const pids = new Set(partnerIds)
  if (st?.campus?.partnerId) pids.add(st.campus.partnerId)
  enr.forEach((x) => x.classSection?.campus?.partnerId && pids.add(x.classSection.campus.partnerId))
  return { ours: enr.length > 0, family: true, subjectIds: enr.map((x) => x.classSection?.level?.subjectId).filter(Boolean) as string[], partnerIds: [...pids] }
}

const unitLines = (e: Full): UnitLine[] => e.prices.map((p) => ({ id: p.id, who: p.who as PriceWho, group: p.group as UnitLine['group'], refId: p.refId, amount: num(p.amount), unit: p.unit as UnitLine['unit'], packDays: p.packDays }))

/** The price of each child (+ adults) for this family; refuses with the reason of the first child who cannot come. */
async function priceAll(e: Full, guardian: { id: string; partnerId?: string | null } | null, children: Person[], adults: number, offer: { pct: number; why: string } | null, grant = false, partnerPrice: number | null = null) {
  const on = firstDay(e).date
  const ls = unitLines(e)
  const out: { kind: 'CHILD' | 'ADULT'; person: Person | null; priceId: string | null; amount: number }[] = []
  for (const c of children) {
    const age = c.birthDate ? ageOn(c.birthDate, on) : null
    if (!ageFits(e, age)) throw new EventsError('AGE', `${c.name}: the age does not suit this event (${e.ageFrom ?? '…'}–${e.ageTo ?? '…'}) · السن مش مناسب للفعالية دي`)
    const f = await factsOf(guardian, c)
    if (!audienceFits(e.audience as Audience, f)) throw new EventsError('AUDIENCE', `${c.name}: ${e.audience === 'OURS' ? 'for children in our groups only · للأطفال اللي في جروبات عندنا بس' : 'for our families only · لعيلاتنا بس'}`)
    const p = quoteFor(ls, 'CHILD', f, c.days?.length ?? null, e.days.length)
    if (p === null) throw new EventsError('NO_PRICE', `${c.name}: this event has no booking for ${c.days ? 'these days' : 'this child'} · الفعالية دي مالهاش حجز ${c.days ? 'بعدد الأيام ده' : 'للطفل ده'}`)
    out.push({ kind: 'CHILD', person: c, priceId: p.priceId, amount: grant ? 0 : partnerPrice === null ? p.amount : Math.min(p.amount, partnerPrice) })
  }
  if (adults > 0) {
    const f = await factsOf(guardian, null)
    const p = quoteFor(ls, 'ADULT', { ...f, ours: f.family }, null, e.days.length)
    if (p === null) throw new EventsError('NO_PRICE', 'This event has no booking for adults · الفعالية دي مالهاش حجز للكبار')
    for (let i = 0; i < adults; i++) out.push({ kind: 'ADULT', person: null, priceId: p.priceId, amount: p.amount })
  }
  // S1196: one offer per booking, the one that saves the family most (a scholarship seat has no price to cut)
  const full = (k: 'CHILD' | 'ADULT') => out.filter((x) => x.kind === k).map((x) => x.amount)
  const won = bestCut(full('CHILD'), full('ADULT'), partnerPrice === null ? offer : null, grant || partnerPrice !== null ? {} : ticketsOf(e.tickets))
  return { rows: out.map((x, i) => ({ ...x, amount: won.amounts[i] })), pct: won.pct, why: won.why }
}

// ── booking ─────────────────────────────────────────────────────────────────

export type Guardian = { id: string; userId: string; firstName: string; lastName: string; phoneNumber: string; city: string | null; partnerId?: string | null }
export const guardianById = (id: string) => prisma.guardian.findUnique({ where: { id }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true, partnerId: true } })

export interface BookInput {
  eventId: string
  guardianId: string
  /** the chosen children: a family person (member / student) */
  people: Person[]
  adults?: number
  source: BookingSource
  channel?: string | null
  photoConsent?: boolean | null
  termsAccepted?: boolean
  byUserId: string | null
  note?: string | null
  /** booked by the waiting list for an invited child (an invite-only event refuses any other booking) */
  invited?: boolean
  /** hunt 18/12: a visitor not signed in booked on a mobile that already has an account — the family's wallet is not touched */
  noWallet?: boolean
  /** S1196: a scholarship seat (the desk only, inside the event's number) */
  grant?: boolean
  /** a trip: the parent's yes and the number to call; the desk may write the name on a signed paper */
  permission?: { name?: string | null; emergency?: string | null } | null
  /** S1200: where the tools box goes */
  shipping?: { address: string; phone?: string | null } | null
  /** S1245: the sponsor may contact the family (kept only when a sponsor asks) */
  partnerOk?: boolean | null
  /** S1402 / S1403: the family's events pass or the gift ticket it got pays for the children */
  passId?: string | null
}

/** Fills the birth dates of the chosen family people (from the family file). */
async function withBirthDates(guardianId: string, people: Person[]): Promise<Person[]> {
  const { familyOf } = await import('@/lib/accounts/engine')
  const fam = await familyOf(guardianId)
  const seen = new Set<string>()
  return people.map((p) => {
    const f = fam.find((x) => (p.studentId && x.studentId === p.studentId) || (p.memberId && x.memberId === p.memberId))
    if (!f) throw new EventsError('NOT_FAMILY', `${p.name}: not in this family · مش من العيلة دي`, 403)
    return { memberId: f.memberId, studentId: f.studentId, name: `${f.firstName}`, birthDate: f.dob, days: p.days ?? null }
  }).filter((p) => { const k = p.studentId ?? p.memberId!; return !seen.has(k) && !!seen.add(k) }) // a child written twice = one seat
}

const uniqueTicket = async () => {
  for (let i = 0; i < 8; i++) {
    const t = code(8, safeRnd)
    if (!(await prisma.eventBooking.findUnique({ where: { ticket: t }, select: { id: true } }))) return t
  }
  throw new EventsError('BUSY', 'Try again · حاول تاني', 503)
}

export async function book(i: BookInput) {
  const e = await rawEvent(i.eventId)
  if (!e) throw notFound()
  if (e.inviteOnly && !i.invited) throw new EventsError('INVITE_ONLY', 'This event is for invited children only · الفعالية دي للأطفال المعزومين بس', 403)
  // hunt 18/12: an event hidden from the families' page is not booked from it
  if (i.source === 'FAMILY' && !e.showPortal && !i.invited && !e.host) throw notFound()
  const staff = i.source === 'DESK'
  const now = new Date()
  const open = i.invited ? e.status === 'PUBLISHED' : staff ? e.status === 'PUBLISHED' && lastDay(e).date >= cairoToday() : bookingOpen({ status: e.status as EventStatus }, firstDay(e), now)
  if (!open) throw new EventsError('CLOSED', 'Booking for this event is closed · الحجز في الفعالية دي اتقفل', 409)
  if (!staff && (e.photoRule === 'TERMS' || e.termsAr || e.termsEn) && !i.termsAccepted) throw new EventsError('TERMS', 'Agree to the event terms first · وافق على شروط الفعالية الأول')
  if (!i.people.length) throw new EventsError('NO_CHILD', 'Choose at least one child · اختار طفل واحد على الأقل')
  const guardian = await guardianById(i.guardianId)
  if (!guardian) throw new EventsError('NOT_FOUND', 'Family not found · العيلة مش موجودة', 404)
  const people: Person[] = await withBirthDates(guardian.id, i.people)
  // batch 5: the chosen days of a camp
  const eventDays = sortDays(e.days).map((d) => d.date)
  for (const p of people) {
    const d = cleanDays(p.days, eventDays)
    if (!d.ok || (d.days && !picksDays(unitLines(e), eventDays.length))) throw new EventsError('DAYS', `${p.name}: choose from the event's days · اختار من أيام الفعالية`)
    if (d.days?.some((x) => x < cairoToday())) throw new EventsError('DAYS', `${p.name}: a day that passed cannot be booked · يوم فات مايتحجزش`)
    p.days = d.days
  }
  const grant = !!i.grant
  if (grant && !staff) throw new EventsError('GRANT', 'Only the office gives a scholarship seat · المكان المنحة من المكتب بس', 403)
  const grants = ticketsOf(e.tickets).grants ?? 0
  if (grant && !grants) throw new EventsError('GRANT', 'This event has no scholarship seats · الفعالية دي مالهاش أماكن منحة', 409)
  const trip = tripOf(e), kit = kitOf(e)
  const { canonicalPhone } = await import('@/lib/accounts/engine')
  const emergency = i.permission?.emergency?.trim() ? canonicalPhone(i.permission.emergency) : null
  if (i.permission?.emergency?.trim() && !emergency) throw new EventsError('PHONE', 'The emergency number is not right · رقم الطوارئ مش صح')
  if (trip?.permission && !staff && !i.invited && (!i.permission || !emergency)) throw new EventsError('PERMISSION', 'Allow the trip and write a number for an emergency · وافق على الرحلة واكتب رقم للطوارئ')
  const address = kit ? i.shipping?.address?.trim().slice(0, 300) : null
  if (kit && !i.invited && !address) throw new EventsError('ADDRESS', 'Write the address for the tools box · اكتب العنوان اللي هنبعت عليه الشنطة')
  const shipping: Shipping | null = address ? { address, phone: (i.shipping?.phone?.trim() || guardian.phoneNumber).slice(0, 20), state: 'TO_SEND' } : null
  // one box for a family, paid with the booking
  const shipFee = shipping && !grant ? r2(kit!.fee) : 0
  // a child is booked once per event
  const already = await prisma.eventAttendee.findMany({
    where: { eventId: e.id, booking: { status: { not: 'CANCELLED' } }, OR: [{ studentId: { in: people.map((p) => p.studentId).filter(Boolean) as string[] } }, { booking: { guardianId: guardian.id }, name: { in: people.map((p) => p.name) } }] },
    select: { name: true },
  })
  if (already.length) throw new EventsError('TWICE', `${already.map((a) => a.name).join(', ')}: already booked · محجوز بالفعل`, 409)
  // batch 3: one offer per booking, the biggest (early, a friend, an old family, the second version)
  const marketing = await import('./marketing')
  const offer = await marketing.offerFor(e, guardian.id, i.channel)
  // batch 4: through a partner's link, inside its kept seats → its price (never higher than ours), and no other offer on top
  const via = partnerOfChannel(i.channel)
  const part = via ? await prisma.eventPartner.findUnique({ where: { eventId_partnerId: { eventId: e.id, partnerId: via } }, select: { seatPrice: true } }) : null
  const ownSeats = async (db: Parameters<typeof holdsOf>[0]) => inPartnerSeats((await holdsOf(db, e.id)).find((h) => h.partnerId === via), people.length, cairoToday())
  const ownPrice = part?.seatPrice != null && !grant && (await ownSeats(prisma)) ? num(part.seatPrice) : null
  const all = await priceAll(e, guardian, people, Math.max(0, Math.min(6, i.adults ?? 0)), offer, grant, ownPrice)
  let priced = all.rows
  const { pct, why } = all
  // S1402 / S1403: a pass pays the children's seats (only inside its limit), so no offer is needed on them
  let passUses = 0
  const passes = i.passId ? await import('./passes') : null
  if (i.passId && passes) {
    const pf = await passes.passFor(i.passId, guardian.id, e.id)
    const { applyPass } = await import('./pass-rules')
    const ap = applyPass(priced, pf.left, pf.maxTicket)
    if (!ap.uses) throw new EventsError('PASS', 'The pass does not cover these children (their price is higher) · الكارنيه مش بيغطي الأطفال دول (سعرهم أعلى)', 409)
    // what the offer had cut is the full price again under the pass: the pass covers the child's seat, whatever it costs
    priced = ap.rows; passUses = ap.uses
  }
  const sponsorAsks = i.partnerOk != null && (await prisma.eventPartner.count({ where: { eventId: e.id, askContact: true } })) > 0
  const total = r2(priced.reduce((s, x) => s + x.amount, 0) + shipFee)
  const ticket = await uniqueTicket()

  const made = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Event WHERE id = ${e.id} FOR UPDATE`
    // hunt 18/12: two taps at the same moment — the «booked once» check again, under the lock
    const twice = await tx.eventAttendee.count({ where: { eventId: e.id, booking: { status: { not: 'CANCELLED' } }, OR: [{ studentId: { in: people.map((p) => p.studentId).filter(Boolean) as string[] } }, { booking: { guardianId: guardian.id }, name: { in: people.map((p) => p.name) } }] } })
    if (twice) throw new EventsError('TWICE', 'Already booked · محجوز بالفعل', 409)
    if (grant) {
      const given = await tx.eventAttendee.count({ where: { eventId: e.id, kind: 'CHILD', booking: { grant: true, status: { not: 'CANCELLED' } } } })
      if (given + people.length > grants) throw new EventsError('GRANT', 'The scholarship seats are all given · أماكن المنحة خلصت', 409)
    }
    // every child on each day he chose; brothers and sisters keep together
    if (ownPrice !== null && !(await ownSeats(tx))) throw new EventsError('BUSY', 'The last of these seats was just taken: book again to see the price · آخر مكان من دول لسه متاخد: احجز تاني وهتشوف السعر', 409)
    const fits = familyFits(await limitFor(tx, e, via), perDay(eventDays, await seated(tx, e.id)), people.map((p) => ({ days: p.days })))
    const where = fits ? 'NOW' : e.waitingList ? 'WAIT' : 'FULL'
    if (where === 'FULL') throw new EventsError('FULL', 'The event is full · الفعالية كملت', 409)
    if (passUses && where !== 'NOW') throw new EventsError('FULL', 'The event is full: a pass books a free seat only · الفعالية كملت: الكارنيه بيحجز مكان فاضي بس', 409)
    if (passUses && passes) await passes.takeUses(tx as Prisma.TransactionClient, i.passId!, passUses)
    return tx.eventBooking.create({
      data: {
        eventId: e.id, ticket, pickupCode: code(4, safeRnd), status: where === 'NOW' ? 'CONFIRMED' : 'WAITING', source: i.source, channel: i.channel?.slice(0, 40) || null,
        guardianId: guardian.id, userId: guardian.userId, contactName: `${guardian.firstName} ${guardian.lastName}`.trim().slice(0, 120), contactPhone: guardian.phoneNumber.slice(0, 20),
        total, discountPct: pct || null, discountWhy: why || null, grant, shipFee, ...(shipping ? { shipping: shipping as never } : {}),
        ...(trip && i.permission ? { permissionAt: now, permissionBy: (i.permission.name?.trim() || `${guardian.firstName} ${guardian.lastName}`).slice(0, 120) } : {}), emergency,
        photoConsent: e.photoRule === 'ASK' ? !!i.photoConsent : null, ...(sponsorAsks ? { partnerOk: !!i.partnerOk } : {}), termsAt: i.termsAccepted ? now : null, note: i.note?.slice(0, 300) || null,
        createdById: i.byUserId, confirmedAt: where === 'NOW' ? now : null, ...(passUses ? { passId: i.passId!, passUses } : {}),
        attendees: { create: priced.map((x) => ({ eventId: e.id, kind: x.kind, name: x.person?.name ?? 'Adult · كبير', birthDate: x.person?.birthDate ?? null, studentId: x.person?.studentId ?? null, memberId: x.person?.memberId ?? null, priceId: x.priceId, amount: x.amount, ...(x.person?.days ? { days: x.person.days } : {}) })) },
      },
      select: { id: true, status: true },
    })
  })
  // before the invoice: the new family is tied to the friend who invited it (S1273)
  await marketing.keepInviter(i.channel, guardian.id).catch((err) => console.warn('[EVENT_REF]', err))
  if (made.status === 'CONFIRMED') await billOrUndo(made.id, total, i.byUserId ?? guardian.userId, { noWallet: i.noWallet })
  await afterBooking(e, guardian, made.id, made.status, i)
  return bookingView(made.id)
}

/** The invoice of a confirmed booking (once): on the first child's student (made from the family person when needed). */
/**
 * hunt 18/12: a confirmed paid seat always has its invoice. If the invoice cannot be made (the child not found in the family,
 * no place, an error) the seat is given back and the booking is refused, instead of a free seat nobody bills.
 */
async function billOrUndo(bookingId: string, total: number, userId: string, o: { noWallet?: boolean } = {}, back: 'CANCELLED' | 'WAITING' = 'CANCELLED') {
  let err: unknown = null
  try { await billBooking(bookingId, userId, o) } catch (e) { err = e }
  if (total <= 0) { if (err) throw err; return }
  const now = await prisma.eventBooking.findUnique({ where: { id: bookingId }, select: { invoiceId: true, event: { select: { payPartnerId: true } } } })
  // batch 4: the families pay at the partner, so there is no invoice of ours
  if (now?.invoiceId || (now?.event.payPartnerId && !err)) return
  console.error('[EVENT_BILL]', bookingId, err)
  await prisma.eventBooking.update({ where: { id: bookingId }, data: back === 'WAITING' ? { status: 'WAITING', confirmedAt: null } : { status: 'CANCELLED', cancelledAt: new Date() } })
  throw new EventsError('BILL', 'The invoice could not be made, so the seat was not kept. Try again or call the branch · الفاتورة ماتعملتش، فالمكان ماتحجزش. جرّب تاني أو كلّم الفرع', 409)
}

/** The student of one child of the family; a child who is not a student yet becomes one (an invoice needs a student). */
export async function studentOf(guardian: Guardian, is: (p: FamilyPerson) => boolean, e: { campusId: string | null; placeKind: string }): Promise<string | null> {
  const { familyOf } = await import('@/lib/accounts/engine')
  const person = (await familyOf(guardian.id)).find((p) => !p.studentId && is(p))
  const campusId = e.campusId ?? (await prisma.campus.findFirst({ where: { kind: 'MAIN', isActive: true }, select: { id: true } }))?.id
  if (!person || !campusId) return null
  return (await import('@/lib/bookings/engine')).studentFor(person, guardian, campusId, e.placeKind === 'ONLINE')
}

/** The invoice of an event (a booking's or a birthday's), kept on its owner row in the same transaction; null = it has one already. */
export async function eventInvoice(i: { studentId: string; event: { id: string; titleAr: string }; userId: string; items: { description: string; amount: number }[]; taken: (tx: Prisma.TransactionClient) => Promise<boolean>; keep: (tx: Prisma.TransactionClient, invoiceId: string) => Promise<unknown> }) {
  const { createWithInvoiceNumber } = await import('@/lib/fees/challan-number')
  const { invoiceDueDate, paymentAccountsSnapshot } = await import('@/lib/fees/payment-settings')
  const { getActiveAcademicYear } = await import('@/lib/academic/engine')
  const [dueDate, bankAccounts, year] = await Promise.all([invoiceDueDate(), paymentAccountsSnapshot(), getActiveAcademicYear()])
  const y = Number(cairoToday().slice(0, 4))
  const total = r2(i.items.reduce((s, x) => s + x.amount, 0))
  return prisma.$transaction(async (tx) => {
    if (await i.taken(tx as Prisma.TransactionClient)) return null
    const made = await createWithInvoiceNumber((challanNumber) => tx.feeInvoice.create({
      data: {
        challanNumber, studentId: i.studentId, month: `Event · فعالية: ${i.event.titleAr}`.slice(0, 190), academicYear: year?.name ?? `${y}-${y + 1}`, dueDate,
        subtotal: total, discount: 0, totalAmount: total, status: 'ISSUED', bankAccounts, issuedBy: i.userId, notes: `EVENT:${i.event.id}`,
        items: { create: i.items.map((x) => ({ ...x, description: x.description.slice(0, 190) })) },
      },
      select: { id: true },
    }), tx)
    await i.keep(tx as Prisma.TransactionClient, made.id)
    return made.id
  })
}

async function billBooking(bookingId: string, userId: string, o: { noWallet?: boolean } = {}) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { attendees: true, event: { include: FULL } } })
  if (!b || b.invoiceId || num(b.total) <= 0 || !b.guardianId || b.event.payPartnerId) return null
  const guardian = await guardianById(b.guardianId)
  if (!guardian) return null
  const child = b.attendees.find((a) => a.kind === 'CHILD')!
  let studentId = child.studentId
  if (!studentId) {
    studentId = await studentOf(guardian, (p) => p.firstName === child.name && p.dob === child.birthDate, b.event)
    if (!studentId) return null
    await prisma.eventAttendee.update({ where: { id: child.id }, data: { studentId } })
  }
  const inv = await eventInvoice({
    studentId, event: b.event, userId, items: [
      ...b.attendees.filter((a) => num(a.amount) > 0).map((a) => ({ description: `${b.event.titleAr} — ${a.name}`, amount: num(a.amount) })),
      ...(num(b.shipFee) > 0 ? [{ description: 'Tools box delivery · توصيل شنطة الأدوات', amount: num(b.shipFee) }] : []),
    ],
    taken: async (tx) => !!(await tx.eventBooking.findUnique({ where: { id: bookingId }, select: { invoiceId: true } }))?.invoiceId,
    keep: (tx, invoiceId) => tx.eventBooking.update({ where: { id: bookingId }, data: { invoiceId } }),
  })
  if (inv && !o.noWallet) {
    try {
      const { autoPay } = await import('@/lib/wallet/engine')
      await autoPay(studentId, { userId, preferInvoiceId: inv, exact: true })
    } catch (err) { console.warn('[EVENT_AUTOPAY]', err) }
  }
  return inv
}

async function afterBooking(e: Full, guardian: Guardian, bookingId: string, status: string, i: BookInput) {
  const waiting = status === 'WAITING'
  try {
    const { notifyGuardian, notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
    await notifyGuardian(guardian.id, 'EVENT_UPDATE', waiting
      ? { title: `Waiting list: ${e.titleEn}`, message: 'The event is full. You are on the waiting list; we tell you when a seat is free.', titleAr: `قائمة الانتظار: ${e.titleAr}`, messageAr: 'الفعالية كملت. انتو في قائمة الانتظار، وهنبلّغكم أول ما مكان يفضى.', relatedId: e.id }
      : { title: `Booked: ${e.titleEn}`, message: `${dayLine(e, false)}. Your ticket is on the events page.`, titleAr: `اتحجز: ${e.titleAr}`, messageAr: `${dayLine(e, true)}. التذكرة في صفحة الفعاليات.`, relatedId: e.id })
    if (i.source !== 'DESK') {
      const staff = await usersWithPermission('events', 'update', e.campusId)
      await notifyUsers(staff, 'EVENT_BOOKING', { title: `New booking: ${e.titleEn}`, message: `${guardian.firstName} ${guardian.lastName}`, titleAr: `حجز جديد: ${e.titleAr}`, messageAr: `${guardian.firstName} ${guardian.lastName}`, relatedId: e.id })
    }
  } catch (err) { console.warn('[EVENT_NOTIFY]', err) }
  try {
    const { touchContact } = await import('@/lib/crm/engine')
    const id = await touchContact({ kind: 'FAMILY', name: `${guardian.firstName} ${guardian.lastName}`, phone: guardian.phoneNumber, guardianId: guardian.id, campusId: e.campusId, source: `EVENT:${e.slug}`, event: { kind: 'BOOKED', refType: 'EVENT', refId: e.id, note: e.titleAr } })
    if (id) await prisma.eventBooking.update({ where: { id: bookingId }, data: { crmContactId: id } })
  } catch (err) { console.warn('[EVENT_CRM]', err) }
  if (i.channel?.startsWith('GP:')) await (await import('./guest-passport')).friendBooked(i.channel, guardian.id, e.id).catch((err) => console.warn('[EVENT_FRIEND]', err))
}

export function dayLine(e: { days: { date: string; start: string }[] }, ar: boolean) {
  const d = sortDays(e.days)[0]
  const day = new Date(`${d.date}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
  return `${day} ${d.start}${e.days.length > 1 ? (ar ? ` (${e.days.length} أيام)` : ` (${e.days.length} days)`) : ''}`
}

/** A free seat goes to the oldest waiting booking that fits whole (brothers and sisters together). */
export async function promoteWaiting(eventId: string, userId: string) {
  const e = await rawEvent(eventId)
  // hunt 18/12: only while booking is open (a seat freed on the day is not charged to a family who can no longer cancel)
  if (!e || !bookingOpen({ status: e.status as EventStatus }, firstDay(e), new Date())) return 0
  const waiting = await prisma.eventBooking.findMany({ where: { eventId, status: 'WAITING' }, orderBy: { createdAt: 'asc' }, include: { attendees: { select: { kind: true, days: true } } } })
  let moved = 0
  for (const w of waiting) {
    const ok = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Event WHERE id = ${eventId} FOR UPDATE`
      if (!familyFits(await limitFor(tx, e, partnerOfChannel(w.channel)), perDay(e.days.map((d) => d.date), await seated(tx, eventId)), w.attendees.filter((a) => a.kind === 'CHILD'))) return false
      await tx.eventBooking.update({ where: { id: w.id }, data: { status: 'CONFIRMED', confirmedAt: new Date() } })
      return true
    })
    if (!ok) continue
    // the seat goes back to the waiting list when the invoice cannot be made (never a free confirmed seat)
    if (!(await billOrUndo(w.id, num(w.total), userId, {}, 'WAITING').then(() => true, () => false))) break
    moved++
    if (w.guardianId) {
      try {
        const { notifyGuardian } = await import('@/lib/notifications/events')
        await notifyGuardian(w.guardianId, 'EVENT_UPDATE', { title: `A seat is yours: ${e.titleEn}`, message: `${dayLine(e, false)}. Your ticket is on the events page.`, titleAr: `المكان بقى ليكم: ${e.titleAr}`, messageAr: `${dayLine(e, true)}. التذكرة في صفحة الفعاليات.`, relatedId: e.id })
      } catch (err) { console.warn('[EVENT_NOTIFY]', err) }
    }
  }
  return moved
}

/** The whole paid rest of an event's invoice goes back to the wallet; the part nobody paid is not owed any more. */
export async function undoInvoice(invoiceId: string, userId: string, o: { whole: boolean; system: boolean; role?: string }) {
  const read = () => prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, paidAmount: true, refundedAmount: true, totalAmount: true } })
  let inv = await read()
  // security night 25/12: a payment landing right now must not end on a cancelled ticket — cut it only while the paid amount is what we read
  for (let i = 0; inv && num(inv.totalAmount) > num(inv.paidAmount) && i < 5; i++) {
    const paid = num(inv.paidAmount)
    const cut = await prisma.feeInvoice.updateMany({ where: { id: inv.id, paidAmount: inv.paidAmount }, data: paid > 0 ? { totalAmount: paid, subtotal: paid, status: 'PAID' } : { status: 'CANCELLED' } })
    if (cut.count) break
    inv = await read()
  }
  if (!inv) return { refunded: 0, pending: false }
  const net = r2(num(inv.paidAmount) - num(inv.refundedAmount))
  if (net <= 0) return { refunded: 0, pending: false }
  const { requestRefund, approveRefund } = await import('@/lib/refunds/engine')
  const out = await requestRefund({ invoiceId: inv.id, amount: net, method: 'WALLET', reason: o.whole ? 'The event was cancelled · الفعالية اتلغت' : 'Event booking cancelled · إلغاء حجز فعالية', userId, role: o.role ?? 'SUPER_ADMIN', ignoreRule: o.whole })
  if (!out.ok) { console.warn('[EVENT_REFUND]', 'message' in out ? out.message : out); return { refunded: 0, pending: false } }
  const done = out.status === 'APPROVED' || (o.system && (await approveRefund(out.refundId, userId)).ok)
  return done ? { refunded: net, pending: false } : { refunded: 0, pending: true }
}

/**
 * Cancel one booking: the paid money goes back to the WALLET (refund line «EVENT»), the unpaid rest of the invoice is cut,
 * and the seat goes to the waiting list. `system` = staff cancelling the whole event / the family inside its window.
 */
async function cancelBookingRow(bookingId: string, userId: string, o: { system: boolean; role?: string; why?: string }) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, select: { id: true, status: true, invoiceId: true, eventId: true } })
  if (!b || b.status === 'CANCELLED') return { refunded: 0, pending: false }
  const whole = o.why === 'EVENT_CANCELLED' || o.why === 'UNPAID'
  // hunt 18/12: refunds switched off for events by the refund rules → the booking stays (the money is never lost silently);
  // when TechNova cancels the whole event the money goes back anyway
  if (b.invoiceId && !whole) {
    const inv = await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { paidAmount: true, refundedAmount: true } })
    if (inv && num(inv.paidAmount) - num(inv.refundedAmount) > 0) {
      const s = await (await import('@/lib/refunds/engine')).suggestRefund(b.invoiceId)
      if (s && !s.allowed) throw new EventsError('NO_REFUND', 'Refunds are off for events (refund rules): the booking stays · الاسترداد مقفول للفعاليات (قواعد الاسترداد)، فالحجز فاضل', 409)
    }
  }
  const won = await prisma.eventBooking.updateMany({ where: { id: b.id, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: userId } })
  if (!won.count) return { refunded: 0, pending: false }
  const back = b.invoiceId ? await undoInvoice(b.invoiceId, userId, { whole, system: o.system, role: o.role }) : { refunded: 0, pending: false }
  await (await import('./passes')).giveBack(b.id).catch((err) => console.error('[EVENT_PASS_BACK]', err))
  await promoteWaiting(b.eventId, userId)
  return back
}

/** The family cancels inside the event's window; staff cancel any time (the refund follows their permission). */
export async function cancelBooking(actor: { userId: string; role: string; guardianId?: string | null }, bookingId: string) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { event: { include: FULL } } })
  if (!b) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  const family = actor.guardianId !== undefined
  if (family) {
    if (b.guardianId !== actor.guardianId) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
    if (!familyMayCancel(firstDay(b.event), b.event.cancelHours, new Date())) throw new EventsError('LATE', `Cancelling is open until ${b.event.cancelHours} hours before the start. Call the office · الإلغاء متاح لحد ${b.event.cancelHours} ساعة قبل البداية. كلّم الفرع`, 409)
    if (b.status === 'CONFIRMED' && (shipOf(b.shipping)?.state ?? 'TO_SEND') !== 'TO_SEND') throw new EventsError('SENT', 'The tools box is on its way: call the office to cancel · شنطة الأدوات اتبعتت: كلّم الفرع علشان تلغي', 409)
  } else if (!(await visible({ id: actor.userId, role: actor.role }, b.event))) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  // hunt 18/12: after the event is closed, or once the child came, the money stays (stamps, certificates and team pay used it)
  if (b.event.status === 'DONE') throw new EventsError('ENDED', 'The event is closed · الفعالية اتقفلت', 409)
  if (await prisma.eventCheckin.count({ where: { attendee: { bookingId: b.id } } })) throw new EventsError('CAME', 'They came already: the booking cannot be cancelled · حضروا بالفعل، الحجز مايتلغيش', 409)
  const out = await cancelBookingRow(b.id, actor.userId, { system: family, role: actor.role })
  try {
    const { notifyUsers, usersWithPermission, notifyGuardian } = await import('@/lib/notifications/events')
    if (family) await notifyUsers(await usersWithPermission('events', 'update', b.event.campusId), 'EVENT_BOOKING', { title: `Booking cancelled: ${b.event.titleEn}`, message: b.contactName, titleAr: `حجز اتلغى: ${b.event.titleAr}`, messageAr: b.contactName, relatedId: b.eventId })
    else if (b.guardianId) await notifyGuardian(b.guardianId, 'EVENT_UPDATE', { title: `Booking cancelled: ${b.event.titleEn}`, message: out.refunded ? `${out.refunded} EGP went back to your wallet.` : 'Your booking was cancelled.', titleAr: `الحجز اتلغى: ${b.event.titleAr}`, messageAr: out.refunded ? `${out.refunded} جنيه رجعوا للمحفظة.` : 'الحجز اتلغى.', relatedId: b.eventId })
  } catch (err) { console.warn('[EVENT_NOTIFY]', err) }
  return out
}

// ── the door ────────────────────────────────────────────────────────────────

export async function bookingByTicket(user: Who, raw: string) {
  const t = normalizeTicket(raw)
  const b = t ? await prisma.eventBooking.findUnique({ where: { ticket: t }, include: { event: { include: FULL } } }) : null
  if (!b || !(await visible(user, b.event))) throw new EventsError('TICKET', 'Ticket not found · التذكرة مش موجودة', 404)
  return b
}

/** Scan at the door: today's day of the event, every person of the booking marked «came». */
export async function checkIn(user: Who, raw: string, eventId?: string) {
  const b = await bookingByTicket(user, raw)
  // the door of one event never ticks another event's ticket
  if (eventId && b.eventId !== eventId) throw new EventsError('OTHER_EVENT', `This ticket is for another event: ${b.event.titleEn} · التذكرة دي لفعالية تانية: ${b.event.titleAr}`, 409)
  if (b.status !== 'CONFIRMED') throw new EventsError('NOT_CONFIRMED', b.status === 'WAITING' ? 'This booking is on the waiting list · الحجز ده في قائمة الانتظار' : 'This booking was cancelled · الحجز ده اتلغى', 409)
  const day = b.event.days.find((d) => d.date === cairoToday())
  if (!day) throw new EventsError('NOT_TODAY', 'The event is not today · الفعالية مش النهارده', 409)
  // S1254: the door opens after the safety list is ticked
  if (((b.event.safety as unknown[] | null) ?? []).length && !b.event.safetyDoneAt) throw new EventsError('SAFETY', 'Tick the safety list first (run sheet) · علّم على قائمة الأمان الأول (جدول الفعالية)', 409)
  if (tripOf(b.event)?.permission && !b.permissionAt) throw new EventsError('PERMISSION', 'No parent permission yet: the family approves it from its events page, or write the name on the signed paper · مفيش تصريح من ولي الأمر: العيلة توافق من صفحة الفعاليات، أو اكتب الاسم اللي على الورقة', 409)
  const all = await prisma.eventAttendee.findMany({ where: { bookingId: b.id }, select: { id: true, name: true, kind: true, days: true } })
  // batch 5: each child only on the days he is booked for
  const kids = all.filter((p) => p.kind === 'CHILD' && onDay(p.days, day.date))
  if (!kids.length) throw new EventsError('NOT_THIS_DAY', 'This ticket is not for today: another day was chosen · التذكرة دي مش لليوم ده: محجوز يوم تاني', 409)
  const people = all.filter((p) => p.kind === 'ADULT' || kids.includes(p))
  // S1383: the same ticket shown again (a copy, or they went out and came back): the door sees it
  const before = await prisma.eventCheckin.count({ where: { dayId: day.id, attendee: { bookingId: b.id } } })
  for (const p of people) await prisma.eventCheckin.upsert({ where: { attendeeId_dayId: { attendeeId: p.id, dayId: day.id } }, create: { attendeeId: p.id, dayId: day.id, byId: user.id }, update: {} })
  const inv = b.invoiceId ? await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { totalAmount: true, paidAmount: true } }) : null
  const unpaid = inv ? r2(num(inv.totalAmount) - num(inv.paidAmount)) : 0
  return { bookingId: b.id, eventId: b.eventId, name: b.contactName, people: people.map((p) => ({ name: p.name, kind: p.kind })), unpaid, invoiceId: b.invoiceId, again: before >= people.length }
}

/** Tick / untick one person on one day by hand. */
export async function setAttendance(user: Who, attendeeId: string, dayId: string, came: boolean) {
  const a = await prisma.eventAttendee.findUnique({ where: { id: attendeeId }, include: { event: { include: FULL }, booking: { select: { status: true } } } })
  if (!a || !(await visible(user, a.event)) || !a.event.days.some((d) => d.id === dayId)) throw notFound()
  if (a.booking.status !== 'CONFIRMED') throw new EventsError('NOT_CONFIRMED', 'Not a confirmed booking · الحجز مش متأكد', 409)
  // hunt 18/12: never a day still to come, never after the event is closed (a late tick would open the rating)
  if (a.event.status !== 'PUBLISHED' || a.event.days.find((d) => d.id === dayId)!.date > cairoToday()) throw new EventsError('NOT_TODAY', 'Attendance is for a day that came, before closing · الحضور ليوم جه، قبل القفل', 409)
  if (came && !onDay(a.days, a.event.days.find((d) => d.id === dayId)!.date)) throw new EventsError('NOT_THIS_DAY', 'He is not booked on this day · مش محجوز في اليوم ده', 409)
  if (came) await prisma.eventCheckin.upsert({ where: { attendeeId_dayId: { attendeeId, dayId } }, create: { attendeeId, dayId, byId: user.id }, update: {} })
  else await prisma.eventCheckin.deleteMany({ where: { attendeeId, dayId } })
  return { came }
}

/** The child is handed over only with the booking's pickup code (S1189). */
export async function pickUp(user: Who, bookingId: string, pickupCode: string, notHim = false) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { event: { include: FULL } } })
  if (!b || !(await visible(user, b.event))) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  if (b.pickupCode !== pickupCode.trim().toUpperCase()) throw new EventsError('WRONG_CODE', 'Wrong pickup code. Do not hand the child over · كود الاستلام غلط. ماتسلّمش الطفل', 403)
  // S2663: the code went to a parent who must not collect the child → the desk confirms that someone else stands here
  if (!notHim) {
    const kids = (await prisma.eventAttendee.findMany({ where: { bookingId, kind: 'CHILD', studentId: { not: null } }, select: { studentId: true } })).map((a) => a.studentId!)
    const barred = await (await import('@/lib/pickup/blocked')).pickupBlocked(kids)
    if ([...barred.values()].some((g) => g.has(b.guardianId ?? ''))) throw new EventsError('BLOCKED', 'STOP: the parent who booked must not collect the child. Hand over only to someone else, or call the manager · استنى: ولي الأمر اللي حجز ممنوع يستلم الطفل. سلّمه لحد تاني من أهله بس، أو كلّم المدير', 409)
  }
  const now = new Date(), many = b.event.days.length > 1
  // batch 5: a camp hands the children over every day
  const day = b.event.days.find((d) => d.date === cairoToday())
  const today = day ? await prisma.eventCheckin.updateMany({ where: { dayId: day.id, outAt: null, attendee: { bookingId, kind: 'CHILD' } }, data: { outAt: now, outById: user.id } }) : { count: 0 }
  const n = await prisma.eventAttendee.updateMany({ where: { bookingId, kind: 'CHILD', ...(many ? {} : { pickedUpAt: null }) }, data: { pickedUpAt: now, pickedUpBy: user.id } })
  return { handed: many ? today.count : n.count }
}

// ── closing: stamps, certificates, team pay ─────────────────────────────────

export async function eventStampId() {
  const found = await prisma.passportStamp.findUnique({ where: { code: 'EVENT_ATTENDED' }, select: { id: true } })
  if (found) return found.id
  try {
    return (await prisma.passportStamp.create({ data: { code: 'EVENT_ATTENDED', nameEn: 'Event', nameAr: 'فعالية', descriptionEn: 'Came to a TechNova event', descriptionAr: 'حضر فعالية من فعاليات TechNova', kind: 'EVENT', repeatable: true, icon: '🎪', color: '#1F7E9F' }, select: { id: true } })).id
  } catch {
    return (await prisma.passportStamp.findUnique({ where: { code: 'EVENT_ATTENDED' }, select: { id: true } }))!.id
  }
}

/**
 * S1332 (owner 18/12): the student card scanned at the door of an event = this child came today + the stamp of THIS event
 * (the same stamp closing gives, so never twice). Only staff who see the event (an instructor: his team), only a child booked
 * into it, only on its day. Logged with the person's name (awardedById).
 */
export async function stampByCard(user: Who, eventId: string, raw: string) {
  const e = await eventFor(user, eventId)
  if (e.status !== 'PUBLISHED') throw new EventsError('STATE', 'The event is not running · الفعالية مش شغالة', 409)
  if (!e.stamp) throw new EventsError('NO_STAMP', 'This event gives no stamp · الفعالية دي مالهاش ختم', 409)
  const day = e.days.find((d) => d.date === cairoToday())
  if (!day) throw new EventsError('NOT_TODAY', 'The event is not today · الفعالية مش النهارده', 409)
  if (((e.safety as unknown[] | null) ?? []).length && !e.safetyDoneAt) throw new EventsError('SAFETY', 'Tick the safety list first (run sheet) · علّم على قائمة الأمان الأول (جدول الفعالية)', 409)
  const { normalizeCardCode } = await import('@/lib/cards/rules')
  const code = normalizeCardCode(raw)
  const st = /^(tn|esa)-qr-/i.test(code) ? await prisma.student.findFirst({ where: { idCardQRCode: code, isActive: true }, select: { id: true, firstName: true, lastName: true } }) : null
  if (!st) throw new EventsError('CARD', 'Student card not found · الكارنيه ده مش متسجل', 404)
  const a = await prisma.eventAttendee.findFirst({ where: { eventId, studentId: st.id, booking: { status: 'CONFIRMED' } }, select: { id: true, days: true } })
  if (a && !onDay(a.days, day.date)) throw new EventsError('NOT_THIS_DAY', 'He is booked on another day · محجوز يوم تاني', 409)
  if (!a) throw new EventsError('NOT_BOOKED', 'This child is not booked into this event · الطفل ده مش حاجز في الفعالية دي', 409)
  await prisma.eventCheckin.upsert({ where: { attendeeId_dayId: { attendeeId: a.id, dayId: day.id } }, create: { attendeeId: a.id, dayId: day.id, byId: user.id }, update: {} })
  const { ensurePassport } = await import('@/lib/passport/engine')
  await ensurePassport(st.id)
  const stampId = await eventStampId()
  let already = false
  try {
    await prisma.studentStamp.create({ data: { stampId, studentId: st.id, refKey: `EVENT:${eventId}`, label: e.titleAr.slice(0, 160), source: 'EVENT', awardedById: user.id } })
    await prisma.eventAttendee.update({ where: { id: a.id }, data: { stampedAt: new Date() } })
    try {
      const { notifyFamilies } = await import('@/lib/notifications/events')
      await notifyFamilies([st.id], 'PASSPORT_STAMP', (x) => ({ title: 'New stamp in the passport', titleAr: 'ختم جديد في الجواز', message: `${x.firstName}: ${e.titleEn}`, messageAr: `${x.firstName}: ${e.titleAr}`, relatedId: st.id }), { includeStudent: true })
    } catch (err) { console.warn('[EVENT_STAMP_NOTIFY]', err) }
  } catch { already = true }
  return { student: `${st.firstName} ${st.lastName}`.trim(), already }
}

/** Close a finished event (once): a stamp (+ certificate) for every student who came, team pay to the pay statement. */
export async function closeEvent(user: Who, id: string, o: { tellWaiting?: boolean } = {}) {
  const e = await eventFor(user, id)
  if (e.status !== 'PUBLISHED') throw new EventsError('STATE', 'Only a published event is closed · الفعالية المنشورة بس اللي تتقفل', 409)
  if (lastDay(e).date > cairoToday()) throw new EventsError('NOT_YET', 'Close it after its last day · اقفلها بعد آخر يوم فيها', 409)
  const done = await prisma.event.updateMany({ where: { id, closedAt: null }, data: { status: 'DONE', closedAt: new Date() } })
  if (!done.count) throw new EventsError('STATE', 'Already closed · اتقفلت قبل كده', 409)
  const came = await prisma.eventAttendee.findMany({ where: { eventId: id, kind: 'CHILD', booking: { status: 'CONFIRMED' }, checkins: { some: {} } }, select: { id: true, studentId: true, name: true } })
  let stamps = 0
  let certificates = 0
  const students = came.filter((c) => c.studentId)
  if (e.stamp && students.length) {
    const stampId = await eventStampId()
    const { ensurePassport } = await import('@/lib/passport/engine')
    for (const c of students) {
      try {
        await ensurePassport(c.studentId!)
        await prisma.studentStamp.create({ data: { stampId, studentId: c.studentId!, refKey: `EVENT:${id}`, label: e.titleAr.slice(0, 160), source: 'EVENT', awardedById: user.id } })
        await prisma.eventAttendee.update({ where: { id: c.id }, data: { stampedAt: new Date() } })
        stamps++
      } catch { /* has it already */ }
    }
  }
  if (e.certificate && students.length) {
    const { issueCertificate } = await import('@/lib/certificates/engine')
    for (const c of students) {
      try {
        const r = await issueCertificate({ studentId: c.studentId!, type: 'COMPLETION', title: `Participation — ${e.titleEn} · شهادة مشاركة — ${e.titleAr}`.slice(0, 190), issuedBy: user.id, scopeKey: `EVENT:${id}`, remarks: `EVENT:${id}`, auto: false, isRevealed: true })
        await prisma.eventAttendee.update({ where: { id: c.id }, data: { certificateId: r.id } })
        certificates++
      } catch (err) { console.warn('[EVENT_CERT]', err) }
    }
  }
  const pay = await teamPayLines(user.id, e)
  // S1198: the volunteers' hours, stamp and certificate
  const volunteers = await (await import('./crew')).closeVolunteers(user.id, e).catch((err) => { console.error('[EVENT_VOLUNTEERS]', err); return 0 })
  // S1288: the rating is asked an hour after the end; who was asked already is not asked again here
  const asked = await prisma.eventBooking.count({ where: { eventId: id, rateAskedAt: { not: null } } })
  await prisma.eventBooking.updateMany({ where: { eventId: id, rateAskedAt: null }, data: { rateAskedAt: new Date() } })
  if (students.length) {
    try {
      const { notifyFamilies } = await import('@/lib/notifications/events')
      await notifyFamilies(students.map((s) => s.studentId!), 'EVENT_UPDATE', (s) => ({ title: `Thank you for coming: ${e.titleEn}`, message: `${s.firstName} got the event stamp in the passport.${asked ? '' : ' Tell us how it was from the events page.'}`, titleAr: `شكرًا إنكم جيتوا: ${e.titleAr}`, messageAr: `${s.firstName} خد ختم الفعالية في الباسبور.${asked ? '' : ' قولولنا كانت إزاي من صفحة الفعاليات.'}`, relatedId: e.id }))
    } catch (err) { console.warn('[EVENT_NOTIFY]', err) }
  }
  // S1331: the passport page of every child who came (a guest's has the gift); a problem here never undoes the closing
  let passports = 0
  try { passports = (await (await import('./guest-passport')).makePassports(id, { ready: true })).made } catch (err) { console.error('[EVENT_PASSPORTS]', err) }
  await (await import('./marketing')).stopMarketing(id, false).catch((err) => console.warn('[EVENT_MARKETING]', err))
  // S1294 + S1295: the next lesson opens for our students who came, and the families' files know it
  await (await import('./after')).afterClose(user.id, e, came.map((c) => ({ id: c.id, studentId: c.studentId }))).catch((err) => console.warn('[EVENT_AFTER]', err))
  await (await import('./after')).partnersAfter(user.id, e).catch((err) => console.warn('[EVENT_PARTNERS]', err))
  // S1384: the families who waited for a seat hear about the next event
  const told = o.tellWaiting === false ? 0 : await (await import('./closing')).tellWaiting(e).catch((err) => { console.warn('[EVENT_WAITING_TOLD]', err); return 0 })
  // owner 21/12: «continue in a group» — the families of the children who came get the offer (now or on its day)
  const go = await (await import('./go')).makeOffers({ ...e, status: 'DONE' } as Full).catch((err) => { console.warn('[EVENT_GO]', err); return 0 })
  return { came: came.length, stamps, certificates, pay, passports, told, volunteers, go }
}

/** Instructors on the team → a pay adjustment (general line of the month) marked EVENT:<id>; others → listed for the salary slip. */
async function teamPayLines(userId: string, e: Full) {
  const income = await eventIncome(e.id)
  const hours = totalHours(e.days)
  const out: { userId: string; amount: number; to: 'PAY_STATEMENT' | 'SALARY_SLIP' }[] = []
  for (const m of e.team) {
    const amount = teamPay({ payMode: m.payMode as never, payAmount: num(m.payAmount) }, { hours, days: e.days.length, income })
    if (amount <= 0 || m.paidRef) continue
    const teacher = await prisma.teacher.findFirst({ where: { userId: m.userId }, select: { id: true } })
    if (teacher) {
      const adj = await prisma.teacherPayAdjustment.create({ data: { teacherId: teacher.id, classSectionId: null, amount, reason: `EVENT:${e.id} ${e.titleAr}`.slice(0, 190), createdBy: userId }, select: { id: true } })
      await prisma.eventTeamMember.update({ where: { id: m.id }, data: { paidRef: `ADJ:${adj.id}` } })
      out.push({ userId: m.userId, amount, to: 'PAY_STATEMENT' })
    } else out.push({ userId: m.userId, amount, to: 'SALARY_SLIP' })
  }
  return out
}

/** Money in for an event: paid − refunded on its booking invoices + what a private event's host paid (batch 5). */
export async function eventIncome(eventId: string) {
  const ids = (await prisma.eventBooking.findMany({ where: { eventId, invoiceId: { not: null } }, select: { invoiceId: true } })).map((b) => b.invoiceId!)
  const host = await prisma.eventHost.findUnique({ where: { eventId }, select: { invoiceId: true, payments: { select: { direction: true, amount: true } } } })
  if (host?.invoiceId) ids.push(host.invoiceId)
  const body = (host ? hostBalance(0, host.payments.map((p) => ({ direction: p.direction, amount: num(p.amount) }))).paid : 0) + (await (await import('./passes')).passIncome(eventId))
  if (!ids.length) return r2(body)
  const a = await prisma.feeInvoice.aggregate({ where: { id: { in: ids } }, _sum: { paidAmount: true, refundedAmount: true } })
  return r2(num(a._sum.paidAmount) - num(a._sum.refundedAmount) + body)
}

// ── views ───────────────────────────────────────────────────────────────────

export const shipOf = (raw: unknown) => (raw && typeof raw === 'object' ? (raw as Shipping) : null)

export async function bookingView(id: string) {
  const b = await prisma.eventBooking.findUnique({ where: { id }, include: { attendees: { select: { id: true, kind: true, name: true, amount: true, studentId: true, days: true, photos: true } }, event: { include: FULL } } })
  if (!b) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  const trip = tripOf(b.event), ship = shipOf(b.shipping), shows = b.event.days.filter((d) => d.isShow)
  const inv = b.invoiceId ? await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { id: true, challanNumber: true, totalAmount: true, paidAmount: true, status: true } }) : null
  return {
    id: b.id, ticket: b.ticket, pickupCode: b.pickupCode, status: b.status, total: num(b.total), eventId: b.eventId, slug: b.event.slug,
    title: { en: b.event.titleEn, ar: b.event.titleAr }, when: { en: dayLine(b.event, false), ar: dayLine(b.event, true) },
    people: b.attendees.map((a) => ({ id: a.id, kind: a.kind, name: a.name, amount: num(a.amount), days: daysOf(a.days) })),
    /** batch 5: a trip's facts and the parent's yes, the tools box, the show day */
    trip: trip && { ...trip, needs: trip.permission && !b.permissionAt, permissionBy: b.permissionBy },
    shipping: ship && { address: ship.address, state: ship.state, ref: ship.ref ?? null }, shipFee: num(b.shipFee),
    show: shows.map((d) => ({ date: d.date, start: d.start, end: d.end })),
    invoice: inv && { id: inv.id, number: inv.challanNumber, total: num(inv.totalAmount), paid: num(inv.paidAmount), status: inv.status },
    mayCancel: b.status !== 'CANCELLED' && familyMayCancel(firstDay(b.event), b.event.cancelHours, new Date()),
    done: b.event.status === 'DONE', rating: b.rating, mayRate: await mayRate(b),
    /** the invitation card for friends (S1273): an open event anyone may book */
    share: b.status !== 'CANCELLED' && b.event.status === 'PUBLISHED' && !b.event.inviteOnly && b.event.audience === 'ANYONE',
    /** an online event: the meeting link, only on a confirmed booking */
    onlineUrl: b.status === 'CONFIRMED' && b.event.placeKind === 'ONLINE' ? b.event.onlineUrl : null,
    /** batch 4: the partners' logos on the ticket, and where the family pays when it is not TechNova */
    partners: await (await import('./partners')).shownPartners(b.eventId), payAt: num(b.total) > 0 ? await collectorName(b.event.payPartnerId) : null,
    /** S1404: the parts of a dear camp and which are paid */
    parts: await partsView(b, inv),
    /** S1405: each of its children's own photos from the event (consent only) */
    album: (await import('./album')).familyAlbum(b.event, b, b.attendees),
    /** S1406: watch the show from home — a confirmed booking, on the show day (every day when the event has no show day) */
    showLive: b.status === 'CONFIRMED' && b.event.showLiveUrl && (shows.length ? shows : b.event.days).some((d) => d.date === cairoToday()) ? b.event.showLiveUrl : null,
  }
}
async function partsView(b: { status: string; total: unknown; confirmedAt: Date | null; createdAt: Date; event: Full }, inv: { totalAmount: unknown; paidAmount: unknown } | null) {
  if (b.status !== 'CONFIRMED' || !inv) return null
  const { planOf, partsState } = await import('./parts')
  const plan = planOf(b.event, num(b.total), (b.confirmedAt ?? b.createdAt).toISOString().slice(0, 10))
  return plan ? partsState(plan, num(inv.paidAmount), cairoToday()).rows : null
}
/** S1404: the day before the event a booking not paid in full is cancelled; what was paid goes back to the wallet. */
export async function cancelForUnpaid(bookingId: string) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, select: { event: { select: { createdById: true } } } })
  if (!b) return null
  return cancelBookingRow(bookingId, b.event.createdById, { system: true, why: 'UNPAID' })
}
const collectorName = async (id: string | null) => (id ? (await prisma.partner.findUnique({ where: { id }, select: { name: true } }))?.name ?? null : null)

export async function listEvents(user: Who, q: { when?: 'upcoming' | 'past' | 'all'; status?: string | null }) {
  const today = cairoToday()
  const places = await loadPlaces(user)
  const where: Record<string, unknown> = {}
  if (q.status) where.status = q.status
  if (q.when === 'upcoming') where.days = { some: { date: { gte: today } } }
  if (q.when === 'past') where.days = { none: { date: { gte: today } } }
  if (user.role === 'TEACHER') where.team = { some: { userId: user.id } }
  else if (!places.all) where.OR = [{ campusId: null }, { campusId: { in: places.campusIds } }]
  const rows = await prisma.event.findMany({ where, include: { days: true, host: { select: { name: true, status: true } } }, orderBy: { createdAt: 'desc' }, take: 300 })
  const ids = rows.map((r) => r.id)
  const [kids, waiting, came] = await Promise.all([
    prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId: { in: ids }, kind: 'CHILD', booking: { status: 'CONFIRMED' } }, _count: { _all: true } }),
    prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId: { in: ids }, kind: 'CHILD', booking: { status: 'WAITING' } }, _count: { _all: true } }),
    prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId: { in: ids }, kind: 'CHILD', checkins: { some: {} } }, _count: { _all: true } }),
  ])
  const campus = new Map((await prisma.campus.findMany({ where: { id: { in: rows.map((r) => r.campusId).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const n = (l: { eventId: string; _count: { _all: number } }[], id: string) => l.find((x) => x.eventId === id)?._count._all ?? 0
  return rows
    .map((r) => {
      const days = sortDays(r.days)
      return {
        id: r.id, slug: r.slug, kind: r.kind, status: r.status, title: { en: r.titleEn, ar: r.titleAr }, place: r.campusId ? campus.get(r.campusId) ?? '' : r.placeKind,
        placeKind: r.placeKind, from: days[0]?.date ?? null, to: days[days.length - 1]?.date ?? null, start: days[0]?.start ?? null, maxSeats: r.maxSeats,
        booked: n(kids, r.id), waiting: n(waiting, r.id), came: n(came, r.id), ageFrom: r.ageFrom, ageTo: r.ageTo, host: r.host?.name ?? null, asked: r.host?.status === 'ASKED' && r.status === 'DRAFT',
      }
    })
    .sort((a, b) => (q.when === 'past' ? (b.from ?? '').localeCompare(a.from ?? '') : (a.from ?? '').localeCompare(b.from ?? '')))
}

export async function eventDetail(user: Who, id: string) {
  const e = await eventFor(user, id)
  const bookings = await prisma.eventBooking.findMany({ where: { eventId: id }, orderBy: { createdAt: 'asc' }, include: { attendees: { include: { checkins: { select: { dayId: true, outAt: true } } } } } })
  const invIds = bookings.map((b) => b.invoiceId).filter(Boolean) as string[]
  const invs = new Map((await prisma.feeInvoice.findMany({ where: { id: { in: invIds } }, select: { id: true, totalAmount: true, paidAmount: true, refundedAmount: true, status: true } })).map((i) => [i.id, i]))
  const users = await (await import('@/lib/contacts/contact-log')).staffNames([...e.team.map((t) => t.userId), ...(e.managerUserId ? [e.managerUserId] : [])])
  const income = await eventIncome(id)
  const staffView = user.role !== 'TEACHER'
  const todayId = e.days.length > 1 ? e.days.find((d) => d.date === cairoToday())?.id : undefined
  return {
    event: {
      ...e, prices: e.prices.map((p) => ({ ...p, amount: num(p.amount) })), team: e.team.map((t) => ({ ...t, payAmount: staffView ? num(t.payAmount) : 0, name: users.get(t.userId) ?? '' })), budget: staffView && e.budget != null ? num(e.budget) : null,
      managerName: e.managerUserId ? users.get(e.managerUserId) ?? '' : '', days: sortDays(e.days),
    },
    ratings: ratingSummary(bookings),
    money: staffView ? { income, billed: r2(bookings.filter((b) => b.status !== 'CANCELLED').reduce((s, b) => s + num(b.total), 0)) } : null,
    bookings: bookings.map((b) => {
      const inv = b.invoiceId ? invs.get(b.invoiceId) : null
      return {
        rating: b.rating, ratingNote: b.ratingNote,
        id: b.id, ticket: b.ticket, status: b.status, source: b.source, channel: b.channel, name: b.contactName, phone: b.contactPhone, total: num(b.total),
        paid: inv ? num(inv.paidAmount) - num(inv.refundedAmount) : 0, invoiceId: b.invoiceId, photoConsent: b.photoConsent, createdAt: b.createdAt, grant: b.grant, permissionBy: b.permissionAt ? b.permissionBy ?? '✓' : null, emergency: b.emergency, shipping: shipOf(b.shipping),
        people: b.attendees.map((a) => ({ id: a.id, kind: a.kind, name: a.name, studentId: a.studentId, days: a.checkins.map((c) => c.dayId), booked: daysOf(a.days), pickedUp: todayId ? a.checkins.some((c) => c.dayId === todayId && c.outAt) : !!a.pickedUpAt, stamped: !!a.stampedAt, certificateId: a.certificateId,
          passport: { note: a.note, projectUrl: a.projectUrl, hasVideo: !!a.noteVideo, photos: ((a.photos as unknown[] | null) ?? []).length, photosAllowed: b.photoConsent === true || (e.photoRule === 'TERMS' && !!b.termsAt) } })),
      }
    }),
  }
}

/** The family page: events that suit at least one child + the family's bookings. */
export async function familyEvents(guardianId: string) {
  const { familyOf } = await import('@/lib/accounts/engine')
  const today = cairoToday()
  const [fam, guardian, rows, mine] = await Promise.all([
    familyOf(guardianId),
    guardianById(guardianId),
    prisma.event.findMany({ where: { status: 'PUBLISHED', showPortal: true, days: { some: { date: { gte: today } } } }, include: FULL }),
    prisma.eventBooking.findMany({ where: { guardianId, OR: [{ status: { not: 'CANCELLED' } }, { cancelledAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }] }, orderBy: { createdAt: 'desc' }, select: { id: true } }),
  ])
  const campus = new Map((await prisma.campus.findMany({ where: { id: { in: rows.map((r) => r.campusId).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const marketing = await import('./marketing')
  const [{ seatsAt }, ambassador] = await Promise.all([marketing.marketingSettings(), marketing.isAmbassador(guardianId)])
  // 20/12: a child who has a place (or waits) is not offered the same event again — the same test as «already booked» in book()
  const has = await prisma.eventAttendee.findMany({
    where: { kind: 'CHILD', eventId: { in: rows.map((r) => r.id) }, booking: { status: { not: 'CANCELLED' } }, OR: [{ studentId: { in: fam.map((p) => p.studentId).filter(Boolean) as string[] } }, { booking: { guardianId } }] },
    select: { eventId: true, studentId: true, memberId: true, name: true, booking: { select: { guardianId: true } } },
  })
  const events = []
  for (const e of rows) {
    if (!bookingOpen({ status: 'PUBLISHED' }, firstDay(e), new Date())) continue
    const fits = []
    for (const p of fam) {
      if (has.some((h) => h.eventId === e.id && ((!!p.studentId && h.studentId === p.studentId) || (h.booking.guardianId === guardianId && ((!!p.memberId && h.memberId === p.memberId) || h.name === p.firstName))))) continue
      const age = p.dob ? ageOn(p.dob, firstDay(e).date) : null
      if (!ageFits(e, age)) continue
      const f = await factsOf(guardian, { studentId: p.studentId, memberId: p.memberId, name: p.firstName })
      if (!audienceFits(e.audience as Audience, f)) continue
      const ls = unitLines(e)
      const whole = quoteFor(ls, 'CHILD', f, null, e.days.length)
      // batch 5: the price by the number of days (index 0 = one day), only where days are chosen
      const byCount = picksDays(ls, e.days.length) ? e.days.map((_, n) => quoteFor(ls, 'CHILD', f, n + 1, e.days.length)?.amount ?? null) : null
      if (!whole && !byCount?.some((x) => x !== null)) continue
      fits.push({ key: p.key, memberId: p.memberId, studentId: p.studentId, name: p.firstName, price: whole?.amount ?? 0, byCount })
    }
    if (!fits.length) continue
    const offer = await marketing.offerFor(e, guardianId)
    const adult = pickPrice(unitLines(e), 'ADULT', { ours: false, subjectIds: [], partnerIds: [] })
    const { left, byDay } = await seatsOf(e)
    const kit = kitOf(e)
    events.push({
      id: e.id, slug: e.slug, kind: e.kind, title: { en: e.titleEn, ar: e.titleAr }, description: { en: e.descriptionEn, ar: e.descriptionAr },
      when: { en: dayLine(e, false), ar: dayLine(e, true) }, days: sortDays(e.days).map((d) => ({ date: d.date, start: d.start, end: d.end, isShow: d.isShow, goal: dayPlanOf(d.plan)?.goal ?? null, left: byDay[d.date] ?? null })), place: e.campusId ? campus.get(e.campusId) ?? '' : e.placeKind === 'ONLINE' ? 'Online · أونلاين' : e.address ?? '',
      partners: await (await import('./partners')).shownPartners(e.id), sponsors: await sponsorsAsking(e.id), payAt: await collectorName(e.payPartnerId),
      seatsLeft: left, waitingList: e.waitingList, photoRule: e.photoRule, terms: { en: e.termsEn, ar: e.termsAr }, cancelHours: e.cancelHours,
      adultPrice: adult === 'FREE' || adult === null ? 0 : cut(adult.amount, offer?.pct ?? 0), children: fits.map((c) => ({ ...c, full: c.price, price: cut(c.price, offer?.pct ?? 0) })),
      adultFull: adult === 'FREE' || adult === null ? 0 : adult.amount, tickets: ticketsOf(e.tickets), trip: tripOf(e), kit: kit && { items: kit.items ?? null, fee: kit.fee },
      offer: offer && { pct: offer.pct, why: offer.why, until: offer.why === 'EARLY' ? marketingOf(e.marketing).earlyUntil ?? null : null }, line: seatsLine(left, seatsAt, e.waitingList),
      share: ambassador && e.audience === 'ANYONE' && !e.inviteOnly,
    })
  }
  const bookings = []
  for (const b of mine) bookings.push(await bookingView(b.id))
  return { events: events.sort((a, b) => a.days[0].date.localeCompare(b.days[0].date)), bookings }
}

/** The public page /e/<slug> (prices shown: it is the booking page; the WEBSITE calendar never shows a price). */
export async function publicEvent(slug: string, o: { preview?: boolean; calendar?: boolean; src?: string | null } = {}) {
  const e = await prisma.event.findUnique({ where: { slug }, include: FULL })
  // an invite-only event has no public page; its calendar file still works for the invited families (no place / link in it)
  if (!e || ((e.status === 'DRAFT' || (e.inviteOnly && !o.calendar)) && !o.preview)) throw notFound()
  const [campus, form, left] = await Promise.all([
    e.campusId ? prisma.campus.findUnique({ where: { id: e.campusId }, select: { name: true, address: true } }) : null,
    e.formId ? prisma.formDef.findUnique({ where: { id: e.formId }, select: { slug: true } }) : null,
    seatsOf(e, partnerOfChannel(o.src)).then((s) => s.left),
  ])
  const c = campus as { name: string; address?: string | null } | null
  const priceText = e.prices.map((p) => ({ who: p.who, group: p.group, label: { en: p.labelEn, ar: p.labelAr }, amount: num(p.amount), unit: p.unit, packDays: p.packDays }))
  const kit = kitOf(e), tk = ticketsOf(e.tickets)
  return {
    lang: e.lang, isPrivate: !!e.host, trip: tripOf(e), kit: kit && { items: kit.items ?? null, fee: kit.fee }, tickets: { groupMin: tk.groupMin ?? null, groupPct: tk.groupPct ?? null, siblingPct: tk.siblingPct ?? null },
    partners: await (await import('./partners')).shownPartners(e.id), payAt: await collectorName(e.payPartnerId),
    id: e.id, slug: e.slug, kind: e.kind, status: e.status, inviteOnly: e.inviteOnly, title: { en: e.titleEn, ar: e.titleAr }, description: { en: e.descriptionEn, ar: e.descriptionAr },
    days: sortDays(e.days).map((d) => ({ date: d.date, start: d.start, end: d.end, isShow: d.isShow, goal: dayPlanOf(d.plan)?.goal ?? null })), when: { en: dayLine(e, false), ar: dayLine(e, true) },
    place: { kind: e.placeKind, name: c?.name ?? null, address: e.placeKind === 'OUTSIDE' ? e.address : c?.address ?? null },
    age: { from: e.ageFrom, to: e.ageTo }, audience: e.audience, seatsLeft: left, waitingList: e.waitingList, prices: priceText,
    terms: { en: e.termsEn, ar: e.termsAr }, photoRule: e.photoRule, open: bookingOpen({ status: e.status as EventStatus }, firstDay(e), new Date()), formSlug: form?.slug ?? null,
  }
}

// ── reminders (24 h / 3 h before the start) ─────────────────────────────────

/** S2665: a booking with a child who passed away is never spoken about (the manager cancels it). */
export async function aboutGone(kids: { studentId: string | null }[]) {
  const ids = kids.map((k) => k.studentId).filter((x): x is string => !!x)
  return ids.length > 0 && (await (await import('@/lib/students/stop')).mayHear(ids, 'EVENT_UPDATE')).length < ids.length
}

let lastRun = 0
/** Throttled (10 min) so it can run from the badge poll as well as the daily job. */
export async function remindDue(now = new Date(), force = false) {
  if (!force && now.getTime() - lastRun < 600_000) return 0
  lastRun = now.getTime()
  const today = cairoToday(now)
  const tomorrow = cairoToday(new Date(now.getTime() + 86_400_000))
  const events = await prisma.event.findMany({ where: { status: 'PUBLISHED', days: { some: { date: { in: [today, tomorrow] } } } }, include: FULL })
  let sent = 0
  const { notifyGuardian } = await import('@/lib/notifications/events')
  for (const e of events) {
    const open = await prisma.eventBooking.findMany({ where: { eventId: e.id, status: 'CONFIRMED', remind3At: null }, select: { id: true, guardianId: true, pickupCode: true, remind24At: true, permissionAt: true, attendees: { where: { kind: 'CHILD' }, select: { studentId: true, days: true } } } })
    const trip = tripOf(e)
    for (const b of open) {
      // batch 5: the family's own first day (a camp by day)
      const mine = sortDays(e.days).find((d) => b.attendees.some((a) => onDay(a.days, d.date))) ?? firstDay(e)
      const left = startsAt(mine).getTime() - now.getTime()
      const which = left <= 0 ? null : left <= 3 * 3_600_000 ? 'remind3At' : left <= 30 * 3_600_000 ? 'remind24At' : null
      if (!which || (which === 'remind24At' && b.remind24At)) continue
      const line = (ar: boolean) => [
        dayLine({ days: [mine] }, ar) + (e.days.length > 1 && mine === firstDay(e) ? (ar ? ` (${e.days.length} أيام)` : ` (${e.days.length} days)`) : ''),
        trip?.meetPlace && `${ar ? 'التجمّع' : 'Meet at'}: ${trip.meetPlace} ${trip.meetAt ?? ''}`.trim(), trip?.bring && `${ar ? 'هاتوا' : 'Bring'}: ${trip.bring}`,
      ].filter(Boolean).join('. ')
      const ask = trip?.permission && !b.permissionAt
      const n = await prisma.eventBooking.updateMany({ where: { id: b.id, [which]: null }, data: { [which]: now, ...(which === 'remind3At' ? { remind24At: now } : {}) } })
      if (!n.count || !b.guardianId) continue
      if (await aboutGone(b.attendees)) continue
      try {
        await notifyGuardian(b.guardianId, 'EVENT_UPDATE', {
          title: `${which === 'remind3At' ? 'Soon' : 'Tomorrow'}: ${e.titleEn}`, message: `${ask ? 'Approve the trip from the events page first. ' : ''}${line(false)}. Bring the ticket. Pickup code: ${b.pickupCode}`,
          titleAr: `${which === 'remind3At' ? 'قرّبت' : 'بكرة'}: ${e.titleAr}`, messageAr: `${ask ? 'وافقوا على تصريح الرحلة من صفحة الفعاليات الأول. ' : ''}${line(true)}. هاتوا التذكرة. كود الاستلام: ${b.pickupCode}`, relatedId: e.id,
        })
        sent++
      } catch (err) { console.warn('[EVENT_REMIND]', err) }
    }
  }
  return sent
}

/** Today tasks. */
export async function eventsTomorrowUnpaid(campusIds: string[] | null) {
  const tomorrow = cairoToday(new Date(Date.now() + 86_400_000))
  const rows = await prisma.eventBooking.findMany({ where: { status: 'CONFIRMED', invoiceId: { not: null }, event: { status: 'PUBLISHED', days: { some: { date: tomorrow } }, ...(campusIds ? { OR: [{ campusId: null }, { campusId: { in: campusIds } }] } : {}) } }, select: { invoiceId: true } })
  if (!rows.length) return 0
  return prisma.feeInvoice.count({ where: { id: { in: rows.map((r) => r.invoiceId!) }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } } })
}
export async function eventsToClose(campusIds: string[] | null) {
  const today = cairoToday()
  return prisma.event.count({ where: { status: 'PUBLISHED', days: { every: { date: { lt: today } } }, ...(campusIds ? { OR: [{ campusId: null }, { campusId: { in: campusIds } }] } : {}) } })
}

export type { EventStatus }
export const familyGuardian = (userId: string) => prisma.guardian.findUnique({ where: { userId }, select: { id: true } })

/** The editor's pickers: places I may use + staff / instructors of those places (for the team and the manager). */
export async function editorOptions(user: Who) {
  const p = await loadPlaces(user)
  const campuses = (await prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true, kind: true }, orderBy: { name: 'asc' } })).filter((c) => allowsCampus(p, c.id))
  const STAFF = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']
  let users = await prisma.user.findMany({ where: { isActive: true, role: { in: STAFF as never } }, select: { id: true, role: true }, take: 500 })
  if (!p.all) {
    const ids = p.campusIds
    const ok = new Set((await prisma.user.findMany({
      where: { id: { in: users.map((u) => u.id) }, OR: [{ admin: { campusId: { in: ids } } }, { secretary: { campusId: { in: ids } } }, { branchManager: { campusId: { in: ids } } }, { accountant: { campusId: { in: ids } } }, { teacher: { campusId: { in: ids } } }, { allLocations: true }, { id: user.id }] },
      select: { id: true },
    })).map((u) => u.id))
    users = users.filter((u) => ok.has(u.id))
  }
  const names = await (await import('@/lib/contacts/contact-log')).staffNames(users.map((u) => u.id))
  const subjects = await prisma.academicSubject.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } })
  return { campuses, people: users.map((u) => ({ id: u.id, role: String(u.role), name: names.get(u.id) ?? '—' })).sort((a, b) => a.name.localeCompare(b.name)), courses: subjects }
}

/** The groups calendar: event days in [from, to] the person may see (team: own events for an instructor). */
export async function eventsInRange(user: Who, from: string, to: string) {
  const places = user.role === 'TEACHER' ? null : await loadPlaces(user)
  const rows = await prisma.event.findMany({
    where: {
      status: { in: ['PUBLISHED', 'DONE'] }, days: { some: { date: { gte: from, lte: to } } },
      ...(user.role === 'TEACHER' ? { team: { some: { userId: user.id } } } : places && !places.all ? { OR: [{ campusId: null }, { campusId: { in: places.campusIds } }] } : {}),
    },
    include: { days: { where: { date: { gte: from, lte: to } }, orderBy: { date: 'asc' } } },
    take: 200,
  })
  return rows.flatMap((e) => e.days.map((d) => ({ id: e.id, kind: e.kind, title: { en: e.titleEn, ar: e.titleAr }, date: d.date, start: d.start, end: d.end })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
}

/**
 * «Tell the families» (once per event): every active student whose age fits (on the first day) and, for an event in a
 * place, who belongs to that place; «our students only» = an active group. One message per child (the bell + WhatsApp
 * when it is set up), with the booking page. Families who already booked are left out.
 */
export async function inviteFamilies(user: Who, id: string) {
  const e = await eventFor(user, id)
  if (e.status !== 'PUBLISHED') throw new EventsError('STATE', 'Publish the event first · انشر الفعالية الأول', 409)
  if (e.inviteOnly || e.host) throw new EventsError('INVITE_ONLY', 'Only the invited children are told about this event · الفعالية دي بيتبلّغ بيها المعزومين بس', 409)
  if (!bookingOpen({ status: 'PUBLISHED' }, firstDay(e), new Date())) throw new EventsError('CLOSED', 'Booking is closed · الحجز اتقفل', 409)
  // the invitations of a moment (S1293) do not count as «told»; an event told before batch 3 has no rows at all
  const rows = await prisma.eventInvite.groupBy({ by: ['reason'], where: { eventId: id }, _count: { _all: true } })
  if (rows.some((r) => r.reason === 'NEW') || (!rows.length && (await prisma.notification.findFirst({ where: { type: 'EVENT_INVITE', relatedId: id }, select: { id: true } })))) throw new EventsError('SENT', 'The families were told already · العيلات اتبلّغت قبل كده', 409)
  const on = firstDay(e).date
  const [y, m, d] = on.split('-').map(Number)
  const born = (years: number) => new Date(Date.UTC(y - years, m - 1, d))
  const places = await loadPlaces(user)
  // hunt 18/12: an online / outside event reaches only the families of the sender's places (unless he sees every place)
  const mine = e.campusId || places.all || user.role === 'SUPER_ADMIN' ? null : places.campusIds
  const students = await prisma.student.findMany({
    where: {
      isActive: true, guardians: { some: {} }, ...(e.campusId ? {} : mine ? { campusId: { in: mine } } : {}),
      ...(e.ageTo != null || e.ageFrom != null ? { dateOfBirth: { ...(e.ageTo != null ? { gt: born(e.ageTo + 1) } : {}), ...(e.ageFrom != null ? { lte: born(e.ageFrom) } : {}) } } : {}),
      ...(e.campusId ? { campusId: e.campusId } : {}),
      ...(e.audience === 'OURS' ? { enrollments: { some: { status: 'ACTIVE' } } } : {}),
    },
    select: { id: true },
    take: 3000,
  })
  const booked = new Set((await prisma.eventAttendee.findMany({ where: { eventId: id, studentId: { not: null }, booking: { status: { not: 'CANCELLED' } } }, select: { studentId: true } })).map((a) => a.studentId!))
  // S1280: not told before, under the week's limit, and never who said «no offers»
  const { ids, skipped } = await (await import('./invites')).claimManual(id, students.map((s) => s.id).filter((s) => !booked.has(s)))
  // S1388: one message per family with the names of all its children
  const { notifyFamiliesOnce } = await import('@/lib/notifications/events')
  const sent = await notifyFamiliesOnce(ids, 'EVENT_INVITE', (names) => ({
    title: `New event for ${names.en}: ${e.titleEn}`, message: `${dayLine(e, false)}. Book from the events page.`,
    titleAr: `فعالية جديدة لـ${names.ar}: ${e.titleAr}`, messageAr: `${dayLine(e, true)}. احجزوا من صفحة الفعاليات.`, relatedId: id,
  }))
  return { children: ids.length, messages: sent, skipped }
}

/** The moment the last day ends. */
export const endsAt = (e: { days: { date: string; end: string }[] }) => { const d = [...e.days].sort((a, b) => (a.date + a.end).localeCompare(b.date + b.end)).at(-1)!; return startsAt({ date: d.date, start: d.end }) }

/** ★ The family rates the event once, within RATE_DAYS of its close, if one of its people came. */
export const RATE_DAYS = 14
async function mayRate(b: { id: string; status: string; rating: number | null; event: { status: string; closedAt: Date | null; days: { date: string; end: string }[] } }) {
  if (b.rating != null || b.status !== 'CONFIRMED') return false
  // S1288: an hour after the end of the last day, or from the closing
  const end = endsAt(b.event).getTime() + 3_600_000, closed = b.event.closedAt?.getTime()
  const from = b.event.status === 'DONE' && closed ? Math.min(end, closed) : b.event.status === 'PUBLISHED' ? end : Infinity
  if (Date.now() < from || Date.now() - Math.max(end, closed ?? 0) > RATE_DAYS * 86_400_000) return false
  return (await prisma.eventCheckin.count({ where: { attendee: { bookingId: b.id } } })) > 0
}

export function ratingSummary(rows: { rating: number | null; ratingNote: string | null; contactName: string }[]) {
  const rated = rows.filter((r) => r.rating != null)
  return {
    count: rated.length,
    average: rated.length ? Math.round((rated.reduce((s, r) => s + r.rating!, 0) / rated.length) * 10) / 10 : null,
    notes: rated.filter((r) => r.ratingNote).map((r) => ({ name: r.contactName, rating: r.rating!, note: r.ratingNote! })),
  }
}

export async function rateBooking(actor: { userId: string; guardianId: string }, bookingId: string, input: unknown) {
  const v = z.object({ rating: z.number().int().min(1).max(5), note: z.string().trim().max(500).optional().nullable(), show: z.boolean().optional() }).safeParse(input)
  if (!v.success) throw new EventsError('INVALID', 'Pick from 1 to 5 · اختار من 1 لـ 5', 400)
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { event: { include: { days: true } } } })
  if (!b || b.guardianId !== actor.guardianId) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  if (!(await mayRate(b))) throw new EventsError('RATE_CLOSED', b.rating != null ? 'Rated already · اتقيّمت قبل كده' : 'Rating is not open for this booking · التقييم مش متاح للحجز ده', 409)
  const done = await prisma.eventBooking.updateMany({ where: { id: bookingId, rating: null }, data: { rating: v.data.rating, ratingNote: v.data.note || null, reviewOk: v.data.note && v.data.rating >= 4 ? !!v.data.show : null, ratedAt: new Date() } })
  if (!done.count) throw new EventsError('RATE_CLOSED', 'Rated already · اتقيّمت قبل كده', 409)
  if (v.data.rating <= 2) {
    try {
      const child = await prisma.eventAttendee.findFirst({ where: { bookingId, studentId: { not: null } }, select: { studentId: true } })
      const note = v.data.note ? ` — «${v.data.note.slice(0, 200)}»` : ''
      const { notifyUsers, managerUserIds } = await import('@/lib/notifications/events')
      await notifyUsers(await managerUserIds(b.event.campusId), 'LOW_RATING', { title: 'Low event rating', titleAr: 'تقييم قليل لفعالية', message: `${b.contactName} rated «${b.event.titleEn}» ${v.data.rating}/5${note}. A complaint was opened to follow it up.`, messageAr: `${b.contactName} قيّم «${b.event.titleAr}» بـ ${v.data.rating}/5${note}. اتفتحت شكوى علشان نتابعها.`, relatedId: b.eventId })
      const { createComplaint } = await import('@/lib/complaints/engine')
      await createComplaint({ senderUserId: actor.userId, senderName: b.contactName, senderRole: 'PARENT', kind: 'COMPLAINT', topic: 'EVENT', body: `تقييم قليل لفعالية «${b.event.titleAr}»: ${v.data.rating}/5${note} · Low event rating «${b.event.titleEn}»: ${v.data.rating}/5`, studentId: child?.studentId ?? null, source: 'AUTO_RATING' })
    } catch (err) { console.warn('[EVENT_LOW_RATING]', err) }
  }
  // S1288: a family that gave 5 of 5 is asked for a Google review
  const googleUrl = v.data.rating === 5 ? (await (await import('./special-settings')).specialSettings()).googleUrl : null
  return { rating: v.data.rating, googleUrl }
}

// ── invite-only events: the waiting-list workshop (owner 18/12 «انقلها بالكامل») ─────────────────────────────────────────

/** Made by the waiting list: a free, published, invite-only event of one day (online or at the queue's place). No booking form. */
export async function makeInviteOnly(user: Who, w: { title: string; date: string; time: string; minutes: number; maxKids?: number | null; note?: string | null; online?: boolean; meetingUrl?: string | null }, campusId: string, sourceKey: string) {
  const [h, m] = w.time.split(':').map(Number)
  const endMin = Math.min(23 * 60 + 59, h * 60 + m + w.minutes)
  const end = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`
  const made = await createEvent(user, {
    kind: 'WORKSHOP', titleEn: w.title, titleAr: w.title, descriptionAr: w.note || null, descriptionEn: w.note || null,
    placeKind: w.online ? 'ONLINE' : 'BRANCH', campusId, onlineUrl: w.online ? w.meetingUrl : null, audience: 'ANYONE',
    maxSeats: w.maxKids ?? null, waitingList: false, cancelHours: 0, showPortal: false, showWebsite: false, photoRule: 'ASK',
    stamp: true, certificate: false, days: [{ date: w.date, start: w.time, end }], prices: [], team: [],
  })
  await prisma.event.update({ where: { id: made.id }, data: { status: 'PUBLISHED', inviteOnly: true, sourceKey: sourceKey.slice(0, 80), campusId } })
  return made.id
}

/** The child's live booking in an invite-only event (one child per booking). */
async function invitedBooking(eventId: string, studentId: string) {
  const a = await prisma.eventAttendee.findFirst({ where: { eventId, studentId, booking: { status: { not: 'CANCELLED' } } }, select: { id: true, bookingId: true, booking: { select: { ticket: true } } } })
  return a
}

/** «Coming» books a seat (a ticket for the door); «not coming» frees it. Quiet: the waiting list tells the family itself. */
export async function seatForInvited(eventId: string, studentId: string, userId: string, yes: boolean) {
  const had = await invitedBooking(eventId, studentId)
  if (!yes) {
    if (had) await cancelBookingRow(had.bookingId, userId, { system: true, why: 'NOT_COMING' })
    return null
  }
  if (had) return had.booking.ticket
  const g = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, guardians: { select: { id: true }, take: 1 } } })
  if (!g?.guardians.length) return null
  const b = await book({ eventId, guardianId: g.guardians[0].id, people: [{ studentId, name: g.firstName }], source: 'DESK', byUserId: userId, invited: true, termsAccepted: true })
  return b?.ticket ?? null
}

/** The desk ticks who came from the waiting list: the same check-in as the door (a child with no booking gets one first). */
export async function invitedCame(eventId: string, studentId: string, userId: string, came: boolean) {
  const e = await rawEvent(eventId)
  const day = e?.days.find((d) => d.date === cairoToday()) ?? e?.days[0]
  if (!e || !day) return
  let a = await invitedBooking(eventId, studentId)
  if (!a && came) { await seatForInvited(eventId, studentId, userId, true); a = await invitedBooking(eventId, studentId) }
  if (!a) return
  const people = await prisma.eventAttendee.findMany({ where: { bookingId: a.bookingId, studentId }, select: { id: true } })
  for (const p of people) {
    if (came) await prisma.eventCheckin.upsert({ where: { attendeeId_dayId: { attendeeId: p.id, dayId: day.id } }, create: { attendeeId: p.id, dayId: day.id, byId: userId }, update: {} })
    else await prisma.eventCheckin.deleteMany({ where: { attendeeId: p.id, dayId: day.id } })
  }
}

/** Cancelled from the waiting list (which tells the families): the event and its seats, quietly. */
export async function cancelInviteOnly(eventId: string, userId: string, reason: string) {
  const done = await prisma.event.updateMany({ where: { id: eventId, status: { in: ['DRAFT', 'PUBLISHED'] } }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason.slice(0, 300) } })
  if (!done.count) return
  const open = await prisma.eventBooking.findMany({ where: { eventId, status: { not: 'CANCELLED' } }, select: { id: true } })
  for (const b of open) await cancelBookingRow(b.id, userId, { system: true, why: 'EVENT_CANCELLED' })
}

/** The tickets of these children in these invite-only events (the waiting card shows them). */
export async function invitedTickets(eventIds: string[], studentIds: string[]) {
  if (!eventIds.length || !studentIds.length) return []
  const rows = await prisma.eventAttendee.findMany({ where: { eventId: { in: eventIds }, studentId: { in: studentIds }, booking: { status: { not: 'CANCELLED' } } }, select: { eventId: true, studentId: true, booking: { select: { ticket: true } } } })
  return rows.map((r) => ({ eventId: r.eventId, studentId: r.studentId!, ticket: r.booking.ticket }))
}
