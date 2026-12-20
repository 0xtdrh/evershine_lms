/**
 * Events batch 1 (owner 18/12, docs/plan-events.md) — the engine: events (create / edit / publish / cancel), booking by a
 * family / guest (through the event's form) / the desk, money (one invoice per booking, wallet, refunds to the wallet),
 * the waiting list, the door (ticket QR, check-in, pickup code), and closing (stamp, certificate, team pay).
 * Pure rules: ./rules.ts. Every booker ends up with a family account (forms AUTO_FAMILY / the desk makes one), so a paid
 * booking always has a real student to bill, like a course booking.
 */
import { randomInt } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { cairoToday } from '@/lib/dates/cairo'
import { allowsCampus, loadPlaces, type Who } from '@/lib/places/server'
import {
  ageFits, ageOn, audienceFits, bookingOpen, code, eventInputSchema, familyMayCancel, normalizeTicket, pickPrice, placeFamily, seatsLeft,
  slugify, sortDays, teamPay, totalHours, type Audience, type BookingSource, type EventInput, type EventStatus, type PriceLine, type PriceWho,
} from './rules'
import { cut, marketingOf, seatsLine } from './marketing-rules'

export class EventsError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}
const notFound = () => new EventsError('NOT_FOUND', 'Event not found · الفعالية مش موجودة', 404)
/** tickets / pickup codes are keys: crypto random, never Math.random */
const safeRnd = () => randomInt(0, 2 ** 30) / 2 ** 30
const r2 = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => Number(v ?? 0)

const FULL = { days: { orderBy: { date: 'asc' as const } }, prices: { orderBy: { sort: 'asc' as const } }, team: true }
export type Full = NonNullable<Awaited<ReturnType<typeof rawEvent>>>
const rawEvent = (id: string) => prisma.event.findUnique({ where: { id }, include: FULL })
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
    address: v.placeKind === 'OUTSIDE' ? v.address || null : null, onlineUrl: v.placeKind === 'ONLINE' ? v.onlineUrl || null : null,
    audience: v.audience, ageFrom: v.ageFrom ?? null, ageTo: v.ageTo ?? null, subjectId: v.subjectId || null, maxSeats: v.maxSeats ?? null,
    waitingList: v.waitingList, cancelHours: v.cancelHours, showPortal: v.showPortal, showWebsite: v.showWebsite, photoRule: v.photoRule,
    termsEn: v.termsEn || null, termsAr: v.termsAr || null, stamp: v.stamp, certificate: v.certificate, managerUserId: v.managerUserId || null,
    ...(v.guest ? { guest: v.guest } : {}),
  }
}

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

const priceRows = (v: EventInput) => v.prices.map((p, i) => ({ who: p.who, group: p.group, refId: p.refId || null, amount: p.amount, labelEn: p.labelEn || null, labelAr: p.labelAr || null, sort: i }))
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
      days: { create: v.days.map((d) => ({ date: d.date, start: d.start, end: d.end, note: d.note || null })) },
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
  await checkPlace(user, v)
  await checkPeople(v)
  const keep = new Set(v.days.map((d) => d.date))
  const used = await prisma.eventCheckin.findMany({ where: { day: { eventId: id } }, select: { day: { select: { date: true } } }, distinct: ['dayId'] })
  const lost = used.map((u) => u.day.date).filter((d) => !keep.has(d))
  if (lost.length) throw new EventsError('DAY_USED', `A day with attendance cannot be removed (${lost.join(', ')}) · يوم عليه حضور مايتشالش`, 409)
  if (v.maxSeats != null) {
    const taken = await takenSeats(prisma, id)
    if (v.maxSeats < taken) throw new EventsError('SEATS', `${taken} children have seats already · فيه ${taken} طفل حاجزين بالفعل`, 409)
  }
  await prisma.$transaction(async (tx) => {
    await tx.event.update({ where: { id }, data: eventData(v) })
    await tx.eventDay.deleteMany({ where: { eventId: id, date: { notIn: [...keep] } } })
    for (const d of v.days) await tx.eventDay.upsert({ where: { eventId_date: { eventId: id, date: d.date } }, create: { eventId: id, date: d.date, start: d.start, end: d.end, note: d.note || null }, update: { start: d.start, end: d.end, note: d.note || null } })
    await tx.eventPrice.deleteMany({ where: { eventId: id } })
    if (v.prices.length) await tx.eventPrice.createMany({ data: priceRows(v).map((p) => ({ ...p, eventId: id })) })
    await tx.eventTeamMember.deleteMany({ where: { eventId: id, userId: { notIn: teamRows(v).map((t) => t.userId) } } })
    for (const t of teamRows(v)) await tx.eventTeamMember.upsert({ where: { eventId_userId: { eventId: id, userId: t.userId } }, create: { ...t, eventId: id }, update: { role: t.role, payMode: t.payMode, payAmount: t.payAmount } })
  })
  if (e.status === 'PUBLISHED') {
    await promoteWaiting(id, user.id)
    await (await import('./marketing')).syncPosts(id, user.id).catch((err) => console.warn('[EVENT_POSTS]', err))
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
  await (await import('./marketing')).afterPublish(user, id).catch((err) => console.warn('[EVENT_MARKETING]', err))
  return { id, slug: e.slug }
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
  return { cancelled: open.length, refunded: r2(refunded) }
}

// ── seats and prices ────────────────────────────────────────────────────────

type Db = Pick<typeof prisma, 'eventAttendee'>
export async function takenSeats(db: Db, eventId: string) {
  return db.eventAttendee.count({ where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED' } } })
}

interface Person { memberId?: string | null; studentId?: string | null; name: string; birthDate?: string | null }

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

const lines = (e: Full): PriceLine[] => e.prices.map((p) => ({ id: p.id, who: p.who as PriceWho, group: p.group as PriceLine['group'], refId: p.refId, amount: num(p.amount) }))

/** The price of each child (+ adults) for this family; refuses with the reason of the first child who cannot come. */
async function priceAll(e: Full, guardian: { id: string; partnerId?: string | null } | null, children: Person[], adults: number, offerPct = 0) {
  const on = firstDay(e).date
  const out: { kind: 'CHILD' | 'ADULT'; person: Person | null; priceId: string | null; amount: number }[] = []
  for (const c of children) {
    const age = c.birthDate ? ageOn(c.birthDate, on) : null
    if (!ageFits(e, age)) throw new EventsError('AGE', `${c.name}: the age does not suit this event (${e.ageFrom ?? '…'}–${e.ageTo ?? '…'}) · السن مش مناسب للفعالية دي`)
    const f = await factsOf(guardian, c)
    if (!audienceFits(e.audience as Audience, f)) throw new EventsError('AUDIENCE', `${c.name}: ${e.audience === 'OURS' ? 'for children in our groups only · للأطفال اللي في جروبات عندنا بس' : 'for our families only · لعيلاتنا بس'}`)
    const p = pickPrice(lines(e), 'CHILD', f)
    if (p === null) throw new EventsError('NO_PRICE', `${c.name}: this event has no booking for this child · الفعالية دي مالهاش حجز للطفل ده`)
    out.push({ kind: 'CHILD', person: c, priceId: p === 'FREE' ? null : p.id, amount: p === 'FREE' ? 0 : cut(p.amount, offerPct) })
  }
  if (adults > 0) {
    const f = await factsOf(guardian, null)
    const p = pickPrice(lines(e), 'ADULT', { ...f, ours: f.family })
    if (p === null) throw new EventsError('NO_PRICE', 'This event has no booking for adults · الفعالية دي مالهاش حجز للكبار')
    for (let i = 0; i < adults; i++) out.push({ kind: 'ADULT', person: null, priceId: p === 'FREE' ? null : p.id, amount: p === 'FREE' ? 0 : cut(p.amount, offerPct) })
  }
  return out
}

// ── booking ─────────────────────────────────────────────────────────────────

type Guardian = { id: string; userId: string; firstName: string; lastName: string; phoneNumber: string; city: string | null; partnerId?: string | null }
const guardianById = (id: string) => prisma.guardian.findUnique({ where: { id }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true, partnerId: true } })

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
}

/** Fills the birth dates of the chosen family people (from the family file). */
async function withBirthDates(guardianId: string, people: Person[]): Promise<Person[]> {
  const { familyOf } = await import('@/lib/accounts/engine')
  const fam = await familyOf(guardianId)
  const seen = new Set<string>()
  return people.map((p) => {
    const f = fam.find((x) => (p.studentId && x.studentId === p.studentId) || (p.memberId && x.memberId === p.memberId))
    if (!f) throw new EventsError('NOT_FAMILY', `${p.name}: not in this family · مش من العيلة دي`, 403)
    return { memberId: f.memberId, studentId: f.studentId, name: `${f.firstName}`, birthDate: f.dob }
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
  if (i.source === 'FAMILY' && !e.showPortal && !i.invited) throw notFound()
  const staff = i.source === 'DESK'
  const now = new Date()
  const open = i.invited ? e.status === 'PUBLISHED' : staff ? e.status === 'PUBLISHED' && lastDay(e).date >= cairoToday() : bookingOpen({ status: e.status as EventStatus }, firstDay(e), now)
  if (!open) throw new EventsError('CLOSED', 'Booking for this event is closed · الحجز في الفعالية دي اتقفل', 409)
  if (!staff && (e.photoRule === 'TERMS' || e.termsAr || e.termsEn) && !i.termsAccepted) throw new EventsError('TERMS', 'Agree to the event terms first · وافق على شروط الفعالية الأول')
  if (!i.people.length) throw new EventsError('NO_CHILD', 'Choose at least one child · اختار طفل واحد على الأقل')
  const guardian = await guardianById(i.guardianId)
  if (!guardian) throw new EventsError('NOT_FOUND', 'Family not found · العيلة مش موجودة', 404)
  const people = await withBirthDates(guardian.id, i.people)
  // a child is booked once per event
  const already = await prisma.eventAttendee.findMany({
    where: { eventId: e.id, booking: { status: { not: 'CANCELLED' } }, OR: [{ studentId: { in: people.map((p) => p.studentId).filter(Boolean) as string[] } }, { booking: { guardianId: guardian.id }, name: { in: people.map((p) => p.name) } }] },
    select: { name: true },
  })
  if (already.length) throw new EventsError('TWICE', `${already.map((a) => a.name).join(', ')}: already booked · محجوز بالفعل`, 409)
  // batch 3: one offer per booking, the biggest (early, a friend, an old family, the second version)
  const marketing = await import('./marketing')
  const offer = await marketing.offerFor(e, guardian.id, i.channel)
  const priced = await priceAll(e, guardian, people, Math.max(0, Math.min(6, i.adults ?? 0)), offer?.pct ?? 0)
  const total = r2(priced.reduce((s, x) => s + x.amount, 0))
  const ticket = await uniqueTicket()

  const made = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Event WHERE id = ${e.id} FOR UPDATE`
    // hunt 18/12: two taps at the same moment — the «booked once» check again, under the lock
    const twice = await tx.eventAttendee.count({ where: { eventId: e.id, booking: { status: { not: 'CANCELLED' } }, OR: [{ studentId: { in: people.map((p) => p.studentId).filter(Boolean) as string[] } }, { booking: { guardianId: guardian.id }, name: { in: people.map((p) => p.name) } }] } })
    if (twice) throw new EventsError('TWICE', 'Already booked · محجوز بالفعل', 409)
    const where = placeFamily({ left: seatsLeft(e.maxSeats, await takenSeats(tx, e.id)), want: people.length, waitingList: e.waitingList })
    if (where === 'FULL') throw new EventsError('FULL', 'The event is full · الفعالية كملت', 409)
    return tx.eventBooking.create({
      data: {
        eventId: e.id, ticket, pickupCode: code(4, safeRnd), status: where === 'NOW' ? 'CONFIRMED' : 'WAITING', source: i.source, channel: i.channel?.slice(0, 40) || null,
        guardianId: guardian.id, userId: guardian.userId, contactName: `${guardian.firstName} ${guardian.lastName}`.trim().slice(0, 120), contactPhone: guardian.phoneNumber.slice(0, 20),
        total, discountPct: total > 0 && offer ? offer.pct : null, discountWhy: total > 0 && offer ? offer.why : null, photoConsent: e.photoRule === 'ASK' ? !!i.photoConsent : null, termsAt: i.termsAccepted ? now : null, note: i.note?.slice(0, 300) || null,
        createdById: i.byUserId, confirmedAt: where === 'NOW' ? now : null,
        attendees: { create: priced.map((x) => ({ eventId: e.id, kind: x.kind, name: x.person?.name ?? 'Adult · كبير', birthDate: x.person?.birthDate ?? null, studentId: x.person?.studentId ?? null, memberId: x.person?.memberId ?? null, priceId: x.priceId, amount: x.amount })) },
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
  const has = (await prisma.eventBooking.findUnique({ where: { id: bookingId }, select: { invoiceId: true } }))?.invoiceId
  if (has) return
  console.error('[EVENT_BILL]', bookingId, err)
  await prisma.eventBooking.update({ where: { id: bookingId }, data: back === 'WAITING' ? { status: 'WAITING', confirmedAt: null } : { status: 'CANCELLED', cancelledAt: new Date() } })
  throw new EventsError('BILL', 'The invoice could not be made, so the seat was not kept. Try again or call the branch · الفاتورة ماتعملتش، فالمكان ماتحجزش. جرّب تاني أو كلّم الفرع', 409)
}

async function billBooking(bookingId: string, userId: string, o: { noWallet?: boolean } = {}) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { attendees: true, event: { include: FULL } } })
  if (!b || b.invoiceId || num(b.total) <= 0 || !b.guardianId) return null
  const guardian = await guardianById(b.guardianId)
  if (!guardian) return null
  const child = b.attendees.find((a) => a.kind === 'CHILD')!
  let studentId = child.studentId
  if (!studentId) {
    const { familyOf } = await import('@/lib/accounts/engine')
    const { studentFor } = await import('@/lib/bookings/engine')
    const person = (await familyOf(guardian.id)).find((p) => !p.studentId && p.firstName === child.name && p.dob === child.birthDate)
    if (!person) return null
    const campusId = b.event.campusId ?? (await prisma.campus.findFirst({ where: { kind: 'MAIN', isActive: true }, select: { id: true } }))?.id
    if (!campusId) return null
    studentId = await studentFor(person, guardian as Guardian, campusId, b.event.placeKind === 'ONLINE')
    await prisma.eventAttendee.update({ where: { id: child.id }, data: { studentId } })
  }
  const { createWithInvoiceNumber } = await import('@/lib/fees/challan-number')
  const { invoiceDueDate, paymentAccountsSnapshot } = await import('@/lib/fees/payment-settings')
  const { getActiveAcademicYear } = await import('@/lib/academic/engine')
  const [dueDate, bankAccounts, year] = await Promise.all([invoiceDueDate(), paymentAccountsSnapshot(), getActiveAcademicYear()])
  const y = Number(cairoToday().slice(0, 4))
  const total = num(b.total)
  const inv = await prisma.$transaction(async (tx) => {
    const fresh = await tx.eventBooking.findUnique({ where: { id: bookingId }, select: { invoiceId: true } })
    if (fresh?.invoiceId) return null
    const made = await createWithInvoiceNumber((challanNumber) => tx.feeInvoice.create({
      data: {
        challanNumber, studentId: studentId!, month: `Event · فعالية: ${b.event.titleAr}`.slice(0, 190), academicYear: year?.name ?? `${y}-${y + 1}`, dueDate,
        subtotal: total, discount: 0, totalAmount: total, status: 'ISSUED', bankAccounts, issuedBy: userId, notes: `EVENT:${b.eventId}`,
        items: { create: b.attendees.filter((a) => num(a.amount) > 0).map((a) => ({ description: `${b.event.titleAr} — ${a.name}`.slice(0, 190), amount: num(a.amount) })) },
      },
      select: { id: true },
    }), tx)
    await tx.eventBooking.update({ where: { id: bookingId }, data: { invoiceId: made.id } })
    return made.id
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
  const waiting = await prisma.eventBooking.findMany({ where: { eventId, status: 'WAITING' }, orderBy: { createdAt: 'asc' }, include: { attendees: { select: { kind: true } } } })
  let moved = 0
  for (const w of waiting) {
    const ok = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Event WHERE id = ${eventId} FOR UPDATE`
      const kids = w.attendees.filter((a) => a.kind === 'CHILD').length
      if (placeFamily({ left: seatsLeft(e.maxSeats, await takenSeats(tx, eventId)), want: kids, waitingList: false }) !== 'NOW') return false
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

/**
 * Cancel one booking: the paid money goes back to the WALLET (refund line «EVENT»), the unpaid rest of the invoice is cut,
 * and the seat goes to the waiting list. `system` = staff cancelling the whole event / the family inside its window.
 */
async function cancelBookingRow(bookingId: string, userId: string, o: { system: boolean; role?: string; why?: string }) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, select: { id: true, status: true, invoiceId: true, eventId: true } })
  if (!b || b.status === 'CANCELLED') return { refunded: 0, pending: false }
  const whole = o.why === 'EVENT_CANCELLED'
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
  let refunded = 0
  let pending = false
  if (b.invoiceId) {
    const inv = await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { id: true, paidAmount: true, refundedAmount: true, totalAmount: true, status: true } })
    if (inv) {
      const paid = num(inv.paidAmount)
      const net = r2(paid - num(inv.refundedAmount))
      // the part nobody paid is not owed any more
      if (num(inv.totalAmount) > paid) await prisma.feeInvoice.update({ where: { id: inv.id }, data: paid > 0 ? { totalAmount: paid, subtotal: paid, status: 'PAID' } : { status: 'CANCELLED' } })
      if (net > 0) {
        const { requestRefund, approveRefund } = await import('@/lib/refunds/engine')
        const out = await requestRefund({ invoiceId: inv.id, amount: net, method: 'WALLET', reason: whole ? 'The event was cancelled · الفعالية اتلغت' : 'Event booking cancelled · إلغاء حجز فعالية', userId, role: o.role ?? 'SUPER_ADMIN', ignoreRule: whole })
        if (out.ok && out.status === 'PENDING' && o.system) {
          const a = await approveRefund(out.refundId, userId)
          if (a.ok) refunded = net
          else pending = true
        } else if (out.ok && out.status === 'APPROVED') refunded = net
        else if (out.ok) pending = true
        else console.warn('[EVENT_REFUND]', 'message' in out ? out.message : out)
      }
    }
  }
  await promoteWaiting(b.eventId, userId)
  return { refunded, pending }
}

/** The family cancels inside the event's window; staff cancel any time (the refund follows their permission). */
export async function cancelBooking(actor: { userId: string; role: string; guardianId?: string | null }, bookingId: string) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { event: { include: FULL } } })
  if (!b) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  const family = actor.guardianId !== undefined
  if (family) {
    if (b.guardianId !== actor.guardianId) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
    if (!familyMayCancel(firstDay(b.event), b.event.cancelHours, new Date())) throw new EventsError('LATE', `Cancelling is open until ${b.event.cancelHours} hours before the start. Call the office · الإلغاء متاح لحد ${b.event.cancelHours} ساعة قبل البداية. كلّم الفرع`, 409)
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
  const people = await prisma.eventAttendee.findMany({ where: { bookingId: b.id }, select: { id: true, name: true, kind: true } })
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
  if (came) await prisma.eventCheckin.upsert({ where: { attendeeId_dayId: { attendeeId, dayId } }, create: { attendeeId, dayId, byId: user.id }, update: {} })
  else await prisma.eventCheckin.deleteMany({ where: { attendeeId, dayId } })
  return { came }
}

/** The child is handed over only with the booking's pickup code (S1189). */
export async function pickUp(user: Who, bookingId: string, pickupCode: string) {
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { event: { include: FULL } } })
  if (!b || !(await visible(user, b.event))) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  if (b.pickupCode !== pickupCode.trim().toUpperCase()) throw new EventsError('WRONG_CODE', 'Wrong pickup code. Do not hand the child over · كود الاستلام غلط. ماتسلّمش الطفل', 403)
  const n = await prisma.eventAttendee.updateMany({ where: { bookingId, kind: 'CHILD', pickedUpAt: null }, data: { pickedUpAt: new Date(), pickedUpBy: user.id } })
  return { handed: n.count }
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
  const a = await prisma.eventAttendee.findFirst({ where: { eventId, studentId: st.id, booking: { status: 'CONFIRMED' } }, select: { id: true } })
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
  if (students.length) {
    try {
      const { notifyFamilies } = await import('@/lib/notifications/events')
      await notifyFamilies(students.map((s) => s.studentId!), 'EVENT_UPDATE', (s) => ({ title: `Thank you for coming: ${e.titleEn}`, message: `${s.firstName} got the event stamp in the passport. Tell us how it was from the events page.`, titleAr: `شكرًا إنكم جيتوا: ${e.titleAr}`, messageAr: `${s.firstName} خد ختم الفعالية في الباسبور. قولولنا كانت إزاي من صفحة الفعاليات.`, relatedId: e.id }))
    } catch (err) { console.warn('[EVENT_NOTIFY]', err) }
  }
  // S1331: the passport page of every child who came (a guest's has the gift); a problem here never undoes the closing
  let passports = 0
  try { passports = (await (await import('./guest-passport')).makePassports(id, { ready: true })).made } catch (err) { console.error('[EVENT_PASSPORTS]', err) }
  await (await import('./marketing')).stopMarketing(id, false).catch((err) => console.warn('[EVENT_MARKETING]', err))
  // S1294 + S1295: the next lesson opens for our students who came, and the families' files know it
  await (await import('./after')).afterClose(user.id, e, came.map((c) => ({ id: c.id, studentId: c.studentId }))).catch((err) => console.warn('[EVENT_AFTER]', err))
  // S1384: the families who waited for a seat hear about the next event
  const told = o.tellWaiting === false ? 0 : await (await import('./closing')).tellWaiting(e).catch((err) => { console.warn('[EVENT_WAITING_TOLD]', err); return 0 })
  return { came: came.length, stamps, certificates, pay, passports, told }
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

/** Money in for an event: paid − refunded on its booking invoices. */
export async function eventIncome(eventId: string) {
  const ids = (await prisma.eventBooking.findMany({ where: { eventId, invoiceId: { not: null } }, select: { invoiceId: true } })).map((b) => b.invoiceId!)
  if (!ids.length) return 0
  const a = await prisma.feeInvoice.aggregate({ where: { id: { in: ids } }, _sum: { paidAmount: true, refundedAmount: true } })
  return r2(num(a._sum.paidAmount) - num(a._sum.refundedAmount))
}

// ── views ───────────────────────────────────────────────────────────────────

export async function bookingView(id: string) {
  const b = await prisma.eventBooking.findUnique({ where: { id }, include: { attendees: { select: { id: true, kind: true, name: true, amount: true, studentId: true } }, event: { include: FULL } } })
  if (!b) throw new EventsError('NOT_FOUND', 'Booking not found · الحجز مش موجود', 404)
  const inv = b.invoiceId ? await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId }, select: { id: true, challanNumber: true, totalAmount: true, paidAmount: true, status: true } }) : null
  return {
    id: b.id, ticket: b.ticket, pickupCode: b.pickupCode, status: b.status, total: num(b.total), eventId: b.eventId, slug: b.event.slug,
    title: { en: b.event.titleEn, ar: b.event.titleAr }, when: { en: dayLine(b.event, false), ar: dayLine(b.event, true) },
    people: b.attendees.map((a) => ({ id: a.id, kind: a.kind, name: a.name, amount: num(a.amount) })),
    invoice: inv && { id: inv.id, number: inv.challanNumber, total: num(inv.totalAmount), paid: num(inv.paidAmount), status: inv.status },
    mayCancel: b.status !== 'CANCELLED' && familyMayCancel(firstDay(b.event), b.event.cancelHours, new Date()),
    done: b.event.status === 'DONE', rating: b.rating, mayRate: await mayRate(b),
    /** the invitation card for friends (S1273): an open event anyone may book */
    share: b.status !== 'CANCELLED' && b.event.status === 'PUBLISHED' && !b.event.inviteOnly && b.event.audience === 'ANYONE',
    /** an online event: the meeting link, only on a confirmed booking */
    onlineUrl: b.status === 'CONFIRMED' && b.event.placeKind === 'ONLINE' ? b.event.onlineUrl : null,
  }
}

export async function listEvents(user: Who, q: { when?: 'upcoming' | 'past' | 'all'; status?: string | null }) {
  const today = cairoToday()
  const places = await loadPlaces(user)
  const where: Record<string, unknown> = {}
  if (q.status) where.status = q.status
  if (q.when === 'upcoming') where.days = { some: { date: { gte: today } } }
  if (q.when === 'past') where.days = { none: { date: { gte: today } } }
  if (user.role === 'TEACHER') where.team = { some: { userId: user.id } }
  else if (!places.all) where.OR = [{ campusId: null }, { campusId: { in: places.campusIds } }]
  const rows = await prisma.event.findMany({ where, include: { days: true }, orderBy: { createdAt: 'desc' }, take: 300 })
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
        booked: n(kids, r.id), waiting: n(waiting, r.id), came: n(came, r.id), ageFrom: r.ageFrom, ageTo: r.ageTo,
      }
    })
    .sort((a, b) => (q.when === 'past' ? (b.from ?? '').localeCompare(a.from ?? '') : (a.from ?? '').localeCompare(b.from ?? '')))
}

export async function eventDetail(user: Who, id: string) {
  const e = await eventFor(user, id)
  const bookings = await prisma.eventBooking.findMany({ where: { eventId: id }, orderBy: { createdAt: 'asc' }, include: { attendees: { include: { checkins: { select: { dayId: true } } } } } })
  const invIds = bookings.map((b) => b.invoiceId).filter(Boolean) as string[]
  const invs = new Map((await prisma.feeInvoice.findMany({ where: { id: { in: invIds } }, select: { id: true, totalAmount: true, paidAmount: true, refundedAmount: true, status: true } })).map((i) => [i.id, i]))
  const users = await (await import('@/lib/contacts/contact-log')).staffNames([...e.team.map((t) => t.userId), ...(e.managerUserId ? [e.managerUserId] : [])])
  const income = await eventIncome(id)
  const staffView = user.role !== 'TEACHER'
  return {
    event: {
      ...e, prices: e.prices.map((p) => ({ ...p, amount: num(p.amount) })), team: e.team.map((t) => ({ ...t, payAmount: staffView ? num(t.payAmount) : 0, name: users.get(t.userId) ?? '' })),
      managerName: e.managerUserId ? users.get(e.managerUserId) ?? '' : '', days: sortDays(e.days),
    },
    ratings: ratingSummary(bookings),
    money: staffView ? { income, billed: r2(bookings.filter((b) => b.status !== 'CANCELLED').reduce((s, b) => s + num(b.total), 0)) } : null,
    bookings: bookings.map((b) => {
      const inv = b.invoiceId ? invs.get(b.invoiceId) : null
      return {
        rating: b.rating, ratingNote: b.ratingNote,
        id: b.id, ticket: b.ticket, status: b.status, source: b.source, channel: b.channel, name: b.contactName, phone: b.contactPhone, total: num(b.total),
        paid: inv ? num(inv.paidAmount) - num(inv.refundedAmount) : 0, invoiceId: b.invoiceId, photoConsent: b.photoConsent, createdAt: b.createdAt,
        people: b.attendees.map((a) => ({ id: a.id, kind: a.kind, name: a.name, studentId: a.studentId, days: a.checkins.map((c) => c.dayId), pickedUp: !!a.pickedUpAt, stamped: !!a.stampedAt, certificateId: a.certificateId,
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
      const price = pickPrice(lines(e), 'CHILD', f)
      if (price === null) continue
      fits.push({ key: p.key, memberId: p.memberId, studentId: p.studentId, name: p.firstName, price: price === 'FREE' ? 0 : price.amount })
    }
    if (!fits.length) continue
    const offer = await marketing.offerFor(e, guardianId)
    const adult = pickPrice(lines(e), 'ADULT', { ours: false, subjectIds: [], partnerIds: [] })
    const left = seatsLeft(e.maxSeats, await takenSeats(prisma, e.id))
    events.push({
      id: e.id, slug: e.slug, kind: e.kind, title: { en: e.titleEn, ar: e.titleAr }, description: { en: e.descriptionEn, ar: e.descriptionAr },
      when: { en: dayLine(e, false), ar: dayLine(e, true) }, days: sortDays(e.days), place: e.campusId ? campus.get(e.campusId) ?? '' : e.placeKind === 'ONLINE' ? 'Online · أونلاين' : e.address ?? '',
      seatsLeft: left, waitingList: e.waitingList, photoRule: e.photoRule, terms: { en: e.termsEn, ar: e.termsAr }, cancelHours: e.cancelHours,
      adultPrice: adult === 'FREE' || adult === null ? 0 : cut(adult.amount, offer?.pct ?? 0), children: fits.map((c) => ({ ...c, price: cut(c.price, offer?.pct ?? 0) })),
      offer: offer && { pct: offer.pct, why: offer.why, until: offer.why === 'EARLY' ? marketingOf(e.marketing).earlyUntil ?? null : null }, line: seatsLine(left, seatsAt, e.waitingList),
      share: ambassador && e.audience === 'ANYONE' && !e.inviteOnly,
    })
  }
  const bookings = []
  for (const b of mine) bookings.push(await bookingView(b.id))
  return { events: events.sort((a, b) => a.days[0].date.localeCompare(b.days[0].date)), bookings }
}

/** The public page /e/<slug> (prices shown: it is the booking page; the WEBSITE calendar never shows a price). */
export async function publicEvent(slug: string, o: { preview?: boolean; calendar?: boolean } = {}) {
  const e = await prisma.event.findUnique({ where: { slug }, include: FULL })
  // an invite-only event has no public page; its calendar file still works for the invited families (no place / link in it)
  if (!e || ((e.status === 'DRAFT' || (e.inviteOnly && !o.calendar)) && !o.preview)) throw notFound()
  const [campus, form, left] = await Promise.all([
    e.campusId ? prisma.campus.findUnique({ where: { id: e.campusId }, select: { name: true, address: true } }) : null,
    e.formId ? prisma.formDef.findUnique({ where: { id: e.formId }, select: { slug: true } }) : null,
    takenSeats(prisma, e.id).then((t) => seatsLeft(e.maxSeats, t)),
  ])
  const c = campus as { name: string; address?: string | null } | null
  const priceText = e.prices.map((p) => ({ who: p.who, group: p.group, label: { en: p.labelEn, ar: p.labelAr }, amount: num(p.amount) }))
  return {
    id: e.id, slug: e.slug, kind: e.kind, status: e.status, inviteOnly: e.inviteOnly, title: { en: e.titleEn, ar: e.titleAr }, description: { en: e.descriptionEn, ar: e.descriptionAr },
    days: sortDays(e.days).map((d) => ({ date: d.date, start: d.start, end: d.end })), when: { en: dayLine(e, false), ar: dayLine(e, true) },
    place: { kind: e.placeKind, name: c?.name ?? null, address: e.placeKind === 'OUTSIDE' ? e.address : c?.address ?? null },
    age: { from: e.ageFrom, to: e.ageTo }, audience: e.audience, seatsLeft: left, waitingList: e.waitingList, prices: priceText,
    terms: { en: e.termsEn, ar: e.termsAr }, photoRule: e.photoRule, open: bookingOpen({ status: e.status as EventStatus }, firstDay(e), new Date()), formSlug: form?.slug ?? null,
  }
}

// ── reminders (24 h / 3 h before the start) ─────────────────────────────────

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
  const { startsAt } = await import('./rules')
  for (const e of events) {
    const start = startsAt(firstDay(e)).getTime()
    const left = start - now.getTime()
    if (left <= 0) continue
    const which = left <= 3 * 3_600_000 ? 'remind3At' : left <= 30 * 3_600_000 ? 'remind24At' : null
    if (!which) continue
    const due = await prisma.eventBooking.findMany({ where: { eventId: e.id, status: 'CONFIRMED', [which]: null }, select: { id: true, guardianId: true, pickupCode: true } })
    for (const b of due) {
      const n = await prisma.eventBooking.updateMany({ where: { id: b.id, [which]: null }, data: { [which]: now, ...(which === 'remind3At' ? { remind24At: now } : {}) } })
      if (!n.count || !b.guardianId) continue
      try {
        await notifyGuardian(b.guardianId, 'EVENT_UPDATE', {
          title: `${which === 'remind3At' ? 'Soon' : 'Tomorrow'}: ${e.titleEn}`, message: `${dayLine(e, false)}. Bring the ticket. Pickup code: ${b.pickupCode}`,
          titleAr: `${which === 'remind3At' ? 'قرّبت' : 'بكرة'}: ${e.titleAr}`, messageAr: `${dayLine(e, true)}. هاتوا التذكرة. كود الاستلام: ${b.pickupCode}`, relatedId: e.id,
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
  if (e.inviteOnly) throw new EventsError('INVITE_ONLY', 'Only the invited children are told about this event · الفعالية دي بيتبلّغ بيها المعزومين بس', 409)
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

/** ★ The family rates the event once, within RATE_DAYS of its close, if one of its people came. */
export const RATE_DAYS = 14
async function mayRate(b: { id: string; status: string; rating: number | null; event: { status: string; closedAt: Date | null } }) {
  if (b.rating != null || b.status !== 'CONFIRMED' || b.event.status !== 'DONE' || !b.event.closedAt) return false
  if (Date.now() - b.event.closedAt.getTime() > RATE_DAYS * 86_400_000) return false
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
  const b = await prisma.eventBooking.findUnique({ where: { id: bookingId }, include: { event: true } })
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
  return { rating: v.data.rating }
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
