/**
 * Events batch 5 — private events. One host pays the whole price and the guests come free by the event's link:
 *   a FAMILY (robotics birthday, S1193): asked from its events page or made by the desk → a normal invoice on the child;
 *   a body (company, school, hotel: S1194) → its own document TN-EVI-YYYY-NNNNN and payments, counted in treasury and the P&L.
 * Never shown in the families' list or on the website, never marketed. Pure rules: ./special-rules.ts.
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { cairoToday, cairoDateTimeToUtc } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import type { Who } from '@/lib/places/server'
import { EventsError, createEvent, dayLine, eventFor, eventInvoice, guardianById, publishEvent, studentOf, undoInvoice, type Full } from './engine'
import { birthdayPrice, hostBalance, hostSchema, type BirthdayPack } from './special-rules'
import { specialSettings } from './special-settings'

const num = (v: unknown) => Number(v ?? 0)
const seesMoney = (u: Who) => u.role !== 'TEACHER' && checkPermission(u.role as never, 'fees', 'read')
const takesMoney = (u: Who) => checkPermission(u.role as never, 'fees', 'create')
const hostOf = async (eventId: string) => {
  const h = await prisma.eventHost.findUnique({ where: { eventId }, include: { payments: { orderBy: { paidAt: 'asc' } } } })
  if (!h) throw new EventsError('NO_HOST', 'This is not a private event · دي مش فعالية خاصة', 404)
  return h
}
type Host = Awaited<ReturnType<typeof hostOf>>
const balanceOf = (h: Host) => hostBalance(num(h.amount), h.payments.map((p) => ({ direction: p.direction, amount: num(p.amount) })))

export async function hostView(user: Who, eventId: string) {
  await eventFor(user, eventId)
  const h = await prisma.eventHost.findUnique({ where: { eventId }, include: { payments: { orderBy: { paidAt: 'asc' } } } })
  if (!h) return null
  const money = seesMoney(user)
  const inv = h.invoiceId && money ? await prisma.feeInvoice.findUnique({ where: { id: h.invoiceId }, select: { id: true, challanNumber: true, totalAmount: true, paidAmount: true, refundedAmount: true, status: true } }) : null
  return {
    kind: h.kind, status: h.status, name: h.name, contactName: h.contactName, phone: h.phone, childName: h.childName, packName: h.packName, note: h.note,
    amount: money ? num(h.amount) : null, takes: money && takesMoney(user),
    invoice: inv && { id: inv.id, number: inv.challanNumber, total: num(inv.totalAmount), paid: num(inv.paidAmount) - num(inv.refundedAmount), status: inv.status },
    body: h.kind !== 'FAMILY' && money ? { number: h.number, issuedAt: h.issuedAt, ...balanceOf(h), payments: h.payments.map((p) => ({ id: p.id, direction: p.direction, amount: num(p.amount), method: p.method, paidAt: p.paidAt, reference: p.reference, note: p.note })) } : null,
  }
}

const hostInput = hostSchema.and(z.object({ childName: z.string().trim().max(120).nullish() }))
/** Makes an event private, or changes its host. The price is fixed once the document is out (a body's: managers only). */
export async function saveHost(user: Who, eventId: string, input: unknown) {
  const e = await eventFor(user, eventId)
  if (user.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  if (e.status !== 'DRAFT' && e.status !== 'PUBLISHED') throw new EventsError('ENDED', 'This event is closed · الفعالية دي اتقفلت', 409)
  const v = hostInput.parse(input)
  const old = await prisma.eventHost.findUnique({ where: { eventId } })
  if (!old && (await prisma.eventBooking.count({ where: { eventId, status: { not: 'CANCELLED' } } }))) throw new EventsError('BOOKED', 'Families booked this event already: make a new private event · فيه عيلات حجزت الفعالية دي: اعمل فعالية خاصة جديدة', 409)
  if (old && (old.invoiceId || old.number) && old.kind !== v.kind) throw new EventsError('FIXED', 'The document is out: the kind stays · الفاتورة طلعت: النوع مايتغيرش', 409)
  if (old && num(old.amount) !== v.amount && (old.invoiceId || (old.number && !checkPermission(user.role as never, 'events', 'approve')))) throw new EventsError('FIXED', 'The invoice is out: the price stays · الفاتورة طلعت: السعر مايتغيرش', 409)

  let family: { guardianId?: string | null; studentId?: string | null; memberId?: string | null; childName?: string | null } = v.kind === 'FAMILY' ? {} : { guardianId: null, studentId: null, memberId: null, childName: null }
  if (v.kind === 'FAMILY' && !old?.guardianId) {
    const acc = await import('@/lib/accounts/engine')
    const phone = v.phone ? acc.canonicalPhone(v.phone) : null
    const g = phone ? await acc.accountByPhone(phone) : null
    if (!g) throw new EventsError('NO_ACCOUNT', 'No family account has this mobile. Make it first from Family accounts · مفيش حساب عيلة على الموبايل ده. اعمله الأول من حسابات العيلات', 409)
    const fam = await acc.familyOf(g.id)
    const name = v.childName?.trim().toLowerCase()
    const child = name ? fam.find((p) => p.firstName.trim().toLowerCase() === name) : fam.length === 1 ? fam[0] : null
    if (!child) throw new EventsError('CHILD', `Write the child's first name as in the account (${fam.map((p) => p.firstName).join(', ') || '—'}) · اكتب اسم الطفل زي ما هو في الحساب`, 409)
    family = { guardianId: g.id, studentId: child.studentId, memberId: child.memberId, childName: child.firstName }
  }
  const row = { kind: v.kind, name: v.name, contactName: v.contactName || null, phone: v.phone || null, amount: v.amount, note: v.note || null, ...family }
  await prisma.$transaction([
    prisma.eventHost.upsert({ where: { eventId }, create: { eventId, ...row, createdById: user.id }, update: row }),
    prisma.eventPrice.deleteMany({ where: { eventId } }),
    prisma.event.update({ where: { id: eventId }, data: { showPortal: false, showWebsite: false } }),
  ])
  // an event that was public before it became private: its posts and answer stop
  if (!old && e.status === 'PUBLISHED') await (await import('./marketing')).stopMarketing(eventId, true).catch((err) => console.warn('[EVENT_MARKETING]', err))
  if (v.kind !== 'FAMILY') await toCrm(eventId, user.id)
  return hostView(user, eventId)
}

const closeAsk = (eventId: string) => prisma.workTask.updateMany({ where: { sourceKey: `EVENT_PARTY:${eventId}`, status: { not: 'DONE' } }, data: { status: 'DONE', doneAt: new Date(), autoClosedAt: new Date() } })

async function toCrm(eventId: string, userId: string) {
  const h = await prisma.eventHost.findUnique({ where: { eventId }, include: { event: { select: { campusId: true, titleAr: true, slug: true } } } })
  if (!h?.phone || h.crmContactId) return
  try {
    const { touchContact } = await import('@/lib/crm/engine')
    const id = await touchContact({ kind: h.kind === 'SCHOOL' ? 'SCHOOL' : 'COMPANY', name: h.contactName || h.name, orgName: h.name, phone: h.phone, campusId: h.event.campusId, source: `EVENT:${h.event.slug}`, event: { kind: 'NOTE', refType: 'EVENT', refId: eventId, note: `فعالية خاصة: ${h.event.titleAr}` }, byUserId: userId })
    if (id) await prisma.eventHost.update({ where: { eventId }, data: { crmContactId: id } })
  } catch (err) { console.warn('[EVENT_CRM]', err) }
}

/**
 * The document: a family's invoice (the wallet pays what it can, like a booking) or a body's number. Asked once; a birthday the
 * family asked for becomes agreed, published, and the family gets the link for its guests.
 */
export async function agree(user: Who, eventId: string, o: { amount?: number | null } = {}) {
  const e = await eventFor(user, eventId)
  if (e.status !== 'DRAFT' && e.status !== 'PUBLISHED') throw new EventsError('ENDED', 'This event is closed · الفعالية دي اتقفلت', 409)
  if (user.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  const h = await hostOf(eventId)
  if (h.invoiceId || h.number) throw new EventsError('DONE', 'The invoice is out already · الفاتورة طلعت قبل كده', 409)
  const amount = o.amount ?? num(h.amount)
  if (amount !== num(h.amount)) await prisma.eventHost.update({ where: { eventId }, data: { amount } })
  if (h.kind === 'FAMILY') await billFamily(user.id, e, h, amount)
  else {
    const { takeNumber } = await import('@/lib/ids/counter')
    await prisma.$transaction(async (tx) => {
      const row = await tx.$queryRaw<{ number: string | null }[]>`SELECT number FROM EventHost WHERE id = ${h.id} FOR UPDATE`
      if (row[0]?.number) return
      const number = await takeNumber(tx as never, { prefix: `TN-EVI-${cairoToday().slice(0, 4)}-`, pad: 5, table: 'EventHost', column: 'number' })
      await tx.eventHost.update({ where: { id: h.id }, data: { number, issuedAt: new Date(), status: 'AGREED' } })
    })
  }
  if (e.status === 'DRAFT') await publishEvent(user, eventId)
  await closeAsk(eventId)
  if (h.guardianId) {
    const { notifyGuardian } = await import('@/lib/notifications/events')
    await notifyGuardian(h.guardianId, 'EVENT_UPDATE', { title: `Agreed: ${e.titleEn}`, titleAr: `اتأكدت: ${e.titleAr}`, message: `${dayLine(e, false)}. The invoice and the link for your guests are on the events page.`, messageAr: `${dayLine(e, true)}. الفاتورة ولينك المعازيم في صفحة الفعاليات.`, relatedId: eventId })
  }
  return hostView(user, eventId)
}

async function billFamily(userId: string, e: Full, h: Host, amount: number) {
  const g = h.guardianId ? await guardianById(h.guardianId) : null
  if (!g) throw new EventsError('NOT_FOUND', 'Family not found · العيلة مش موجودة', 404)
  const member = h.memberId ? await prisma.familyMember.findUnique({ where: { id: h.memberId }, select: { studentId: true } }) : null
  const studentId = h.studentId ?? member?.studentId ?? (await studentOf(g, (p) => p.memberId === h.memberId, e))
  if (!studentId) throw new EventsError('BILL', 'The invoice could not be made: check the child in the family account · الفاتورة ماتعملتش: راجع الطفل في حساب العيلة', 409)
  await prisma.eventHost.update({ where: { id: h.id }, data: { studentId, status: 'AGREED' } })
  if (amount <= 0) return
  const inv = await eventInvoice({
    studentId, event: e, userId, items: [{ description: `${e.titleAr}${h.packName ? ` — ${h.packName}` : ''}`, amount }],
    taken: async (tx) => {
      const row = await tx.$queryRaw<{ invoiceId: string | null }[]>`SELECT invoiceId FROM EventHost WHERE id = ${h.id} FOR UPDATE`
      return !!row[0]?.invoiceId
    },
    keep: (tx, invoiceId) => tx.eventHost.update({ where: { id: h.id }, data: { invoiceId, issuedAt: new Date() } }),
  })
  if (inv) await (await import('@/lib/wallet/engine')).autoPay(studentId, { userId, preferInvoiceId: inv, exact: true }).catch((err) => console.warn('[EVENT_AUTOPAY]', err))
}

export const hostPaymentSchema = z.object({
  direction: z.enum(['IN', 'OUT']).default('IN'), amount: z.number().positive().max(10_000_000), method: z.string().trim().min(1).max(50),
  paidAt: realDay(), reference: z.string().trim().max(120).nullish(), note: z.string().trim().max(300).nullish(),
})
/** Money of a body: what it pays us, or what we give back. Never more than it owes / than it paid. */
/** The same rights as a yes / no (a repeated press: lib/http/once.ts). */
export const mayTakeHostMoney = async (user: Who, eventId: string) => checkPermission(user.role as never, 'events', 'read') && user.role !== 'TEACHER' && takesMoney(user) && eventFor(user, eventId).then(() => true, () => false)

export async function addHostPayment(user: Who, eventId: string, input: unknown) {
  await eventFor(user, eventId)
  if (user.role === 'TEACHER' || !takesMoney(user)) throw new EventsError('FORBIDDEN', 'Finance people record payments · المالية بس اللي تسجّل الدفع', 403)
  const v = hostPaymentSchema.parse(input)
  if (v.paidAt > cairoToday()) throw new EventsError('DATE', 'The date is in the future · التاريخ لسه ماجاش')
  const { isActivePaymentMethod } = await import('@/lib/fees/payment-settings')
  if (!(await isActivePaymentMethod(v.method))) throw new EventsError('METHOD', 'Choose a payment method from the list · اختار طريقة دفع من القايمة')
  await prisma.$transaction(async (tx) => {
    const h = (await tx.$queryRaw<{ id: string; kind: string; number: string | null; amount: unknown }[]>`SELECT id, kind, number, amount FROM EventHost WHERE eventId = ${eventId} FOR UPDATE`)[0]
    if (!h || h.kind === 'FAMILY') throw new EventsError('NO_HOST', 'A family pays its invoice · العيلة بتدفع الفاتورة بتاعتها', 409)
    if (!h.number) throw new EventsError('NO_NUMBER', 'Issue the invoice first · طلّع الفاتورة الأول', 409)
    const b = hostBalance(num(h.amount), (await tx.eventHostPayment.findMany({ where: { hostId: h.id } })).map((p) => ({ direction: p.direction, amount: num(p.amount) })))
    const most = v.direction === 'IN' ? b.left : b.paid
    if (v.amount > most + 0.001) throw new EventsError('TOO_MUCH', v.direction === 'IN' ? `Only ${Math.max(0, most)} EGP is left · المتبقي ${Math.max(0, most)} جنيه بس` : `Only ${Math.max(0, most)} EGP was paid · المدفوع ${Math.max(0, most)} جنيه بس`, 409)
    await tx.eventHostPayment.create({ data: { hostId: h.id, direction: v.direction, amount: v.amount, method: v.method, paidAt: cairoDateTimeToUtc(v.paidAt, '12:00'), reference: v.reference || null, note: v.note || null, recordedById: user.id } })
  })
  return hostView(user, eventId)
}

/** The whole private event was cancelled: a family's money goes back to its wallet; a body's balance shows what we owe. */
export async function refundHost(eventId: string, userId: string) {
  const h = await hostOf(eventId)
  const e = await prisma.event.findUnique({ where: { id: eventId }, select: { titleAr: true, titleEn: true, cancelReason: true } })
  await closeAsk(eventId)
  const back = h.invoiceId ? (await undoInvoice(h.invoiceId, userId, { whole: true, system: true })).refunded : 0
  // nothing is owed any more; what a body paid stays visible as ours to return
  if (h.kind !== 'FAMILY' && h.number) await prisma.eventHost.update({ where: { id: h.id }, data: { amount: 0 } })
  if (h.guardianId) {
    const { notifyGuardian } = await import('@/lib/notifications/events')
    await notifyGuardian(h.guardianId, 'EVENT_UPDATE', {
      title: h.status === 'ASKED' ? `Not possible this time: ${e?.titleEn}` : `Cancelled: ${e?.titleEn}`, titleAr: h.status === 'ASKED' ? `مش هينفع المرة دي: ${e?.titleAr}` : `اتلغت: ${e?.titleAr}`,
      message: [e?.cancelReason, back ? `${back} EGP went back to your wallet.` : null].filter(Boolean).join('. ') || 'Call the branch for another date.',
      messageAr: [e?.cancelReason, back ? `${back} جنيه رجعوا للمحفظة.` : null].filter(Boolean).join('. ') || 'كلّموا الفرع لميعاد تاني.', relatedId: eventId,
    })
  }
  return back
}

// ── the family asks for a birthday (S1193) ──────────────────────────────────

const askSchema = z.object({
  packId: z.string().max(12), memberId: z.string().max(40).nullish(), studentId: z.string().max(40).nullish(),
  date: realDay(), start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), guests: z.number().int().min(1).max(200), note: z.string().trim().max(400).nullish(),
})
const addMinutes = (hm: string, n: number) => { const [h, m] = hm.split(':').map(Number); const x = h * 60 + m + n; return x >= 1440 ? null : `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }

export async function askBirthday(guardianId: string, userId: string, input: unknown) {
  const v = askSchema.parse(input)
  const s = (await specialSettings()).birthday
  const pack = s.on ? s.packs.find((p) => p.id === v.packId) : null
  if (!pack) throw new EventsError('PACK', 'This package is not offered now · الباقة دي مش متاحة دلوقتي', 409)
  const soonest = new Date(Date.parse(`${cairoToday()}T12:00:00Z`) + s.daysBefore * 86_400_000).toISOString().slice(0, 10)
  if (v.date < soonest) throw new EventsError('SOON', `Choose a day from ${soonest} · اختار يوم من ${soonest} أو بعده`, 409)
  if (Date.parse(v.date) > Date.now() + 365 * 86_400_000) throw new EventsError('FAR', 'Choose a day within a year · اختار يوم خلال سنة', 409)
  const end = addMinutes(v.start, pack.minutes)
  if (!end) throw new EventsError('LATE', 'Start earlier: the party must end the same day · ابدأوا بدري: الحفلة لازم تخلص في نفس اليوم')
  const g = await guardianById(guardianId)
  if (!g) throw new EventsError('NOT_FOUND', 'Family not found · العيلة مش موجودة', 404)
  const child = (await (await import('@/lib/accounts/engine')).familyOf(guardianId)).find((p) => (v.studentId && p.studentId === v.studentId) || (v.memberId && p.memberId === v.memberId))
  if (!child) throw new EventsError('CHILD', 'Choose the birthday child · اختار صاحب عيد الميلاد', 403)
  if (await prisma.eventHost.count({ where: { guardianId, status: 'ASKED', event: { status: 'DRAFT' } } })) throw new EventsError('ASKED', 'Your last request is with the branch; they will call you · طلبكم اللي فات عند الفرع وهيكلّموكم', 409)

  const own = child.studentId ? (await prisma.student.findUnique({ where: { id: child.studentId }, select: { campusId: true, campus: { select: { kind: true } } } })) : null
  const campusId = own?.campus.kind === 'MAIN' ? own.campusId : (await prisma.campus.findFirst({ where: { kind: 'MAIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id ?? null
  const { managerUserIds, notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
  const owner = (await managerUserIds(campusId))[0]
  if (!owner || !campusId) throw new EventsError('BRANCH', 'Call the branch to book it · كلّموا الفرع علشان تحجزوها', 409)
  const made = await createEvent({ id: owner, role: 'SUPER_ADMIN' } as Who, {
    kind: 'BIRTHDAY', titleAr: `عيد ميلاد ${child.firstName}`.slice(0, 120), titleEn: `${child.firstName}'s birthday`.slice(0, 120), descriptionAr: pack.textAr || null, descriptionEn: pack.textEn || null,
    placeKind: 'BRANCH', campusId, audience: 'ANYONE', maxSeats: Math.max(v.guests, pack.kids), waitingList: false, showPortal: false, showWebsite: false, stamp: true, managerUserId: owner,
    days: [{ date: v.date, start: v.start, end }], prices: [], team: [],
  })
  await prisma.eventHost.create({ data: {
    eventId: made.id, kind: 'FAMILY', status: 'ASKED', name: `${g.firstName} ${g.lastName}`.slice(0, 120), phone: g.phoneNumber.slice(0, 20), guardianId, studentId: child.studentId, memberId: child.memberId, childName: child.firstName,
    packName: pack.ar, amount: birthdayPrice(pack, v.guests, s.extraChild), note: [`عدد الأطفال: ${v.guests}`, v.note].filter(Boolean).join(' · ').slice(0, 500), createdById: userId,
  } })
  const e = await eventFor({ id: owner, role: 'SUPER_ADMIN' } as Who, made.id)
  await (await import('./marketing')).eventTask(e, `EVENT_PARTY:${made.id}`, `🎂 طلب عيد ميلاد: ${child.firstName} (${g.phoneNumber}) — كلّم العيلة وأكّد`, 'SECRETARY', cairoToday(), { userId: owner, high: true }).catch((err) => console.warn('[EVENT_TASK]', err))
  await notifyUsers(await usersWithPermission('events', 'update', campusId), 'EVENT_BOOKING', { title: `Birthday request: ${child.firstName}`, titleAr: `طلب عيد ميلاد: ${child.firstName}`, message: `${g.firstName} ${g.lastName} · ${dayLine(e, false)}`, messageAr: `${g.firstName} ${g.lastName} · ${dayLine(e, true)}`, relatedId: made.id })
  return familyParties(guardianId)
}

/** The family's side: the packages it may ask for and its own private events (with the guests' link once agreed). */
export async function familyParties(guardianId: string) {
  const s = (await specialSettings()).birthday
  const people = s.on && s.packs.length ? (await (await import('@/lib/accounts/engine')).familyOf(guardianId)).map((p) => ({ key: p.key, memberId: p.memberId, studentId: p.studentId, name: p.firstName })) : []
  const rows = await prisma.eventHost.findMany({ where: { guardianId, event: { status: { in: ['DRAFT', 'PUBLISHED'] }, days: { some: { date: { gte: cairoToday() } } } } }, include: { event: { include: { days: true } } }, orderBy: { createdAt: 'desc' }, take: 10 })
  const inv = new Map((await prisma.feeInvoice.findMany({ where: { id: { in: rows.map((r) => r.invoiceId).filter(Boolean) as string[] } }, select: { id: true, totalAmount: true, paidAmount: true } })).map((i) => [i.id, i]))
  const guests = new Map((await prisma.eventAttendee.groupBy({ by: ['eventId'], where: { eventId: { in: rows.map((r) => r.eventId) }, kind: 'CHILD', booking: { status: 'CONFIRMED' } }, _count: { _all: true } })).map((x) => [x.eventId, x._count._all]))
  return {
    packs: s.on ? s.packs.map((p: BirthdayPack) => ({ id: p.id, title: { en: p.en || p.ar, ar: p.ar }, text: { en: p.textEn || p.textAr, ar: p.textAr || p.textEn }, kids: p.kids, minutes: p.minutes, price: p.price })) : [],
    people, extraChild: s.extraChild, from: new Date(Date.parse(`${cairoToday()}T12:00:00Z`) + s.daysBefore * 86_400_000).toISOString().slice(0, 10),
    mine: rows.map((r) => {
      const i = r.invoiceId ? inv.get(r.invoiceId) : null
      return {
        id: r.eventId, title: { en: r.event.titleEn, ar: r.event.titleAr }, when: { en: dayLine(r.event, false), ar: dayLine(r.event, true) }, asked: r.status === 'ASKED', pack: r.packName, amount: num(r.amount),
        link: r.event.status === 'PUBLISHED' ? `/e/${r.event.slug}` : null, guests: guests.get(r.eventId) ?? 0, seats: r.event.maxSeats, invoice: i ? { id: i.id, total: num(i.totalAmount), paid: num(i.paidAmount) } : null,
      }
    }),
  }
}

/** Today: birthday requests nobody answered yet. */
export const partiesToAnswer = (campusIds: string[] | null) =>
  prisma.eventHost.count({ where: { status: 'ASKED', event: { status: 'DRAFT', ...(campusIds ? { OR: [{ campusId: null }, { campusId: { in: campusIds } }] } : {}) } } })

/** The printed invoice of a body. */
export async function hostDocument(user: Who, eventId: string) {
  const e = await eventFor(user, eventId)
  if (!seesMoney(user)) throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  const h = await hostOf(eventId)
  if (!h.number) throw new EventsError('NO_NUMBER', 'Issue the invoice first · طلّع الفاتورة الأول', 409)
  const { publicPaymentAccounts } = await import('@/lib/fees/payment-settings')
  return {
    number: h.number, issuedAt: h.issuedAt, cancelled: e.status === 'CANCELLED', lang: e.lang, name: h.name, contactName: h.contactName, phone: h.phone, note: h.note,
    title: { en: e.titleEn, ar: e.titleAr }, when: { en: dayLine(e, false), ar: dayLine(e, true) }, days: e.days.map((d) => ({ date: d.date, start: d.start, end: d.end })), seats: e.maxSeats,
    amount: num(h.amount), ...balanceOf(h), payments: h.payments.map((p) => ({ direction: p.direction, amount: num(p.amount), method: p.method, paidAt: p.paidAt })), accounts: await publicPaymentAccounts(),
  }
}
