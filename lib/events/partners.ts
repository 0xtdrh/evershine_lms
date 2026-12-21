/**
 * Events batch 4 (docs/plan-events.md) — the partners of one event (S1228): its roles, money (S1230), kept seats and link (S1231),
 * sponsor package (S1244), who collects, ratings (S1236), and what goes into the partner's statement. Pure rules: ./partner-rules.ts.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import type { Who } from '@/lib/places/server'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { EventsError, eventFor, eventIncome, firstDay, isPublicEvent, takenSeats, type Full } from './engine'
import { addDays } from './marketing-rules'
import { holdsOf } from './partner-seats'
import { PARTNER_ROLE_NAME, cleanPartnerSettings, eventPartnerSchema, eventShare, heldSeats, packOf, partnerSettingsSchema, piecesOf, ratingSchema, rolesOf, type MoneyPiece } from './partner-rules'

const num = (v: unknown) => Number(v ?? 0)
const r2 = (n: number) => Math.round(n * 100) / 100
const KEY = 'events.partners'
export const partnerSettings = async () => cleanPartnerSettings(await getSetting(KEY, {}))
export async function savePartnerSettings(input: unknown, userId: string) {
  // a part may be sent alone (the packages, or the photos switch): the rest stays as saved
  const v = partnerSettingsSchema.parse({ ...(await partnerSettings()), ...((input && typeof input === 'object') ? input : {}) })
  await setSetting(KEY, v, userId)
  return v
}

const office = (u: Who) => { if (u.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403) }
/** The money between us and a partner: managers and the partners' accounts people. */
const mayMoney = (u: Who) => checkPermission(u.role as never, 'events', 'approve') || checkPermission(u.role as never, 'partner_finance', 'update')
const seesMoney = (u: Who) => u.role !== 'TEACHER' && (mayMoney(u) || checkPermission(u.role as never, 'fees', 'read'))

// ── the numbers of one partner in one event ─────────────────────────────────

export async function shareFacts(eventId: string, partnerId: string, partnerCollects: boolean) {
  const all = { status: 'CONFIRMED' }, via = { ...all, channel: { startsWith: `PARTNER:${partnerId}` } }, child = { eventId, kind: 'CHILD' }
  const [came, brought, booked, income] = await Promise.all([
    prisma.eventAttendee.count({ where: { ...child, booking: all, checkins: { some: {} } } }),
    prisma.eventAttendee.count({ where: { ...child, booking: via, checkins: { some: {} } } }),
    prisma.eventAttendee.count({ where: { ...child, booking: via } }),
    partnerCollects ? prisma.eventBooking.aggregate({ where: { eventId, status: 'CONFIRMED' }, _sum: { total: true } }).then((a) => num(a._sum.total)) : eventIncome(eventId),
  ])
  return { came, brought, booked, income }
}
/** The balance of every partner of an event (+ = they owe us), for its account. */
export async function partnersBalance(eventId: string, payPartnerId: string | null | undefined): Promise<number> {
  const rows = await prisma.eventPartner.findMany({ where: { eventId }, select: { partnerId: true, pieces: true } })
  let sum = 0
  for (const r of rows) {
    const pieces = piecesOf(r.pieces), own = r.partnerId === payPartnerId
    if (pieces.length) sum += eventShare(pieces, await shareFacts(eventId, r.partnerId, own), own).balance
  }
  return r2(sum)
}

// ── the team's screen ───────────────────────────────────────────────────────

export const logoUrl = (l: { partnerId: string; updatedAt: Date }) => `/api/public/partner-logo/${l.partnerId}?v=${l.updatedAt.getTime()}`
export async function logosOf(ids: string[]) {
  return new Map((await prisma.partnerLogo.findMany({ where: { partnerId: { in: ids } }, select: { partnerId: true, updatedAt: true } })).map((l) => [l.partnerId, logoUrl(l)]))
}

export async function eventPartners(user: Who, eventId: string) {
  office(user)
  const e = await eventFor(user, eventId)
  const rows = await prisma.eventPartner.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' } })
  const ids = rows.map((r) => r.partnerId)
  const [partners, logos, links, statements, holds, settings, all, agreed] = await Promise.all([
    prisma.partner.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, contactName: true, contactPhone: true } }),
    logosOf(ids),
    prisma.eventLink.findMany({ where: { eventId, channel: { in: ids.map((i) => `PARTNER:${i}`) }, variant: 'A' }, select: { channel: true, code: true, views: true } }),
    prisma.partnerStatement.findMany({ where: { id: { in: rows.map((r) => r.statementId).filter((x): x is string => !!x) } }, select: { id: true, number: true, status: true } }),
    holdsOf(prisma, eventId), partnerSettings(),
    prisma.partner.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 500 }),
    prisma.eventBooking.count({ where: { eventId, status: 'CONFIRMED', partnerOk: true } }),
  ])
  const money = seesMoney(user)
  const list = []
  for (const r of rows) {
    const p = partners.find((x) => x.id === r.partnerId), own = e.payPartnerId === r.partnerId, pieces = piecesOf(r.pieces), pack = packOf(r.pack)
    const f = await shareFacts(eventId, r.partnerId, own)
    const l = links.find((x) => x.channel === `PARTNER:${r.partnerId}`), s = statements.find((x) => x.id === r.statementId)
    list.push({
      id: r.id, partnerId: r.partnerId, name: p?.name ?? '—', contact: p?.contactName ?? null, phone: p?.contactPhone ?? null, roles: rolesOf(r.roles), logo: logos.get(r.partnerId) ?? null, showLogo: r.showLogo,
      seats: r.seats, seatPrice: r.seatPrice === null ? null : num(r.seatPrice), holdUntil: r.holdUntil, usedSeats: holds.find((h) => h.partnerId === r.partnerId)?.used ?? f.booked,
      askContact: r.askContact, agreed: r.askContact ? agreed : null, packKey: pack?.key ?? null, packName: pack && { en: pack.en || pack.ar, ar: pack.ar },
      pieces: money ? pieces : [], share: money && pieces.length ? eventShare(pieces, f, own) : null, collects: own,
      link: l?.code ?? null, views: l?.views ?? 0, booked: f.booked, came: f.brought, ourRating: r.ourRating, ourNote: r.ourNote, theirRating: r.theirRating, theirNote: r.theirNote,
      statement: s ? { number: s.number, status: s.status } : null,
    })
  }
  return {
    list, packs: settings.packs.map((p) => ({ ...p, amount: money ? p.amount : 0 })), choices: all.filter((p) => !ids.includes(p.id)), status: e.status, isPublic: isPublicEvent(e), maxSeats: e.maxSeats,
    editable: e.status !== 'CANCELLED', mayEdit: checkPermission(user.role as never, 'events', 'update'), mayMoney: mayMoney(user), seesMoney: money,
  }
}
/** The logos a family sees on the event page, its ticket, the certificate and the event screen (S1232). */
export async function shownPartners(eventId: string) {
  const rows = await prisma.eventPartner.findMany({ where: { eventId, showLogo: true }, orderBy: { createdAt: 'asc' }, select: { partnerId: true, roles: true } })
  if (!rows.length) return []
  const ids = rows.map((r) => r.partnerId)
  const [partners, logos] = await Promise.all([prisma.partner.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }), logosOf(ids)])
  return rows.map((r) => {
    const role = rolesOf(r.roles)[0]
    return { name: partners.find((p) => p.id === r.partnerId)?.name ?? '', role: role ? { en: PARTNER_ROLE_NAME[role].en, ar: PARTNER_ROLE_NAME[role].ar } : null, logo: logos.get(r.partnerId) ?? null }
  }).filter((p) => p.name)
}

const step = (name: string, f: () => Promise<unknown>) => f().catch((err) => console.warn(`[EVENT_PARTNER:${name}]`, err))
/** Adds a partner to an event, or changes its part. The money stays as it is for who may not decide it. */
export async function saveEventPartner(user: Who, eventId: string, input: unknown) {
  office(user)
  const e = await eventFor(user, eventId)
  if (e.status === 'CANCELLED') throw new EventsError('ENDED', 'This event was cancelled · الفعالية دي اتلغت', 409)
  const v = eventPartnerSchema.parse(input)
  const partner = await prisma.partner.findUnique({ where: { id: v.partnerId }, select: { id: true, name: true, isActive: true } })
  const old = await prisma.eventPartner.findUnique({ where: { eventId_partnerId: { eventId, partnerId: v.partnerId } } })
  if (!partner || (!partner.isActive && !old)) throw new EventsError('NOT_FOUND', 'Partner not found · الشريك مش موجود', 404)
  if (old?.statementId) throw new EventsError('SETTLED', 'Its money is in a statement already · فلوسه في كشف حساب بالفعل', 409)
  if (v.holdUntil && v.holdUntil > firstDay(e).date) throw new EventsError('HOLD', 'The seats are kept until the event day at most · المقاعد بتتحجز لحد يوم الفعالية بالكتير')
  const money = mayMoney(user), before = piecesOf(old?.pieces), oldPack = packOf(old?.pack)
  if (!money && (v.pieces.length || v.packKey) && (JSON.stringify(v.pieces) !== JSON.stringify(before) || (v.packKey ?? null) !== (oldPack?.key ?? null))) throw new EventsError('FORBIDDEN', 'Managers set the money with a partner · المسؤولين بس اللي يحددوا الفلوس مع الشريك', 403)
  const pack = !money ? oldPack : !v.packKey ? null : oldPack?.key === v.packKey ? oldPack : (await partnerSettings()).packs.find((p) => p.key === v.packKey) ?? null
  // a package is its own sponsorship line: the same money is never written twice
  const pieces: MoneyPiece[] = !money ? before : [...(v.pieces as MoneyPiece[]).filter((p) => !(pack && p.kind === 'SPONSOR')), ...(pack && pack.amount > 0 ? [{ kind: 'SPONSOR' as const, value: pack.amount }] : [])]
  const row = {
    roles: v.roles, pieces: pieces as unknown as Prisma.InputJsonValue, seats: v.seats ?? null, seatPrice: v.seats ? v.seatPrice ?? null : null, holdUntil: v.seats ? v.holdUntil || null : null,
    showLogo: v.showLogo, askContact: v.askContact && v.roles.includes('SPONSOR'), pack: pack ? (pack as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
  }
  const saved = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Event WHERE id = ${eventId} FOR UPDATE`
    const r = await tx.eventPartner.upsert({ where: { eventId_partnerId: { eventId, partnerId: v.partnerId } }, create: { eventId, partnerId: v.partnerId, ...row, createdById: user.id }, update: row })
    if (e.maxSeats !== null && v.seats) {
      const over = (await takenSeats(tx, eventId)) + heldSeats(await holdsOf(tx, eventId), cairoToday()) - e.maxSeats
      if (over > 0) throw new EventsError('SEATS', `Only ${Math.max(0, v.seats - over)} seats can be kept · ينفع نحجز ${Math.max(0, v.seats - over)} مكان بس`, 409)
    }
    return r
  })
  const { promoteWaiting, syncForm } = await import('./engine')
  if (isPublicEvent(e)) await step('link', async () => (await import('./marketing')).addLink(user, eventId, { partnerId: v.partnerId }))
  if (pack && pack.key !== oldPack?.key) await step('benefits', () => benefitTasks(user.id, e, saved.id, partner.name, pack.key, pack.benefits))
  if (oldPack && oldPack.key !== pack?.key) await step('benefits', () => dropTasks(`EVENT_SPONSOR:${saved.id}:${oldPack.key}:`))
  if (v.roles.includes('CLIENT')) await step('host', () => prisma.eventHost.updateMany({ where: { eventId, kind: { not: 'FAMILY' } }, data: { partnerId: v.partnerId } }))
  if (e.status === 'PUBLISHED') await step('form', () => syncForm(user, eventId))
  // fewer kept seats may free one for a family that waits
  if (old?.seats) await step('waiting', () => promoteWaiting(eventId, user.id))
  if (!old) await step('tell', () => tellPartner(v.partnerId, { title: `You are part of: ${e.titleEn}`, titleAr: `إنتو معانا في: ${e.titleAr}`, message: 'Your link, seats and numbers are on the Events screen.', messageAr: 'اللينك والمقاعد والأرقام في شاشة الفعاليات.' }))
  return eventPartners(user, eventId)
}
/** Every benefit of a package is a task, so nothing promised is forgotten. */
async function benefitTasks(userId: string, e: Full, partId: string, name: string, key: string, benefits: string[]) {
  const { eventTask } = await import('./marketing')
  const due = addDays(firstDay(e).date, -3), today = cairoToday()
  for (const [i, b] of benefits.entries()) await eventTask(e, `EVENT_SPONSOR:${partId}:${key}:${i}`, `⭐ ${name}: ${b}`, 'MARKETING', due < today ? today : due, { userId, href: `/dashboard/events?id=${e.id}&part=PARTNERS` })
}
const dropTasks = (prefix: string) => prisma.workTask.updateMany({ where: { sourceKey: { startsWith: prefix }, status: { not: 'DONE' } }, data: { status: 'DONE', doneAt: new Date(), autoClosedAt: new Date() } })

export async function removeEventPartner(user: Who, eventId: string, partnerId: string) {
  office(user)
  const e = await eventFor(user, eventId)
  const r = await prisma.eventPartner.findUnique({ where: { eventId_partnerId: { eventId, partnerId } } })
  if (!r) throw new EventsError('NOT_FOUND', 'Partner not found · الشريك مش موجود', 404)
  if (r.statementId) throw new EventsError('SETTLED', 'Its money is in a statement already · فلوسه في كشف حساب بالفعل', 409)
  if (piecesOf(r.pieces).length && !mayMoney(user)) throw new EventsError('FORBIDDEN', 'It has money: a manager removes it · عليه فلوس: المسؤول هو اللي يشيله', 403)
  if (e.payPartnerId === partnerId) throw new EventsError('COLLECTS', 'The families pay at this partner: change that first · العيلات بتدفع عند الشريك ده: غيّر دي الأول', 409)
  await prisma.eventPartner.delete({ where: { id: r.id } })
  await step('benefits', () => dropTasks(`EVENT_SPONSOR:${r.id}:`))
  const { promoteWaiting, syncForm } = await import('./engine')
  if (r.seats) await step('waiting', () => promoteWaiting(eventId, user.id))
  if (e.status === 'PUBLISHED') await step('form', () => syncForm(user, eventId))
  return eventPartners(user, eventId)
}

/** Who takes the families' money. Fixed once a paid booking exists: half the families would have paid somewhere else. */
export async function setCollector(user: Who, eventId: string, partnerId: string | null) {
  office(user)
  const e = await eventFor(user, eventId)
  if (!mayMoney(user)) throw new EventsError('FORBIDDEN', 'Managers decide who collects · المسؤولين بس اللي يحددوا مين بيحصّل', 403)
  if (e.status !== 'DRAFT' && e.status !== 'PUBLISHED') throw new EventsError('ENDED', 'This event is closed · الفعالية دي اتقفلت', 409)
  if (e.host) throw new EventsError('PRIVATE', 'A private event is paid by its host · الفعالية الخاصة صاحبها هو اللي بيدفع', 409)
  if (partnerId && !(await prisma.eventPartner.count({ where: { eventId, partnerId } }))) throw new EventsError('NOT_FOUND', 'Add the partner to the event first · ضيف الشريك للفعالية الأول', 404)
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Event WHERE id = ${eventId} FOR UPDATE`
    if (await tx.eventBooking.count({ where: { eventId, status: { not: 'CANCELLED' }, total: { gt: 0 } } })) throw new EventsError('BOOKED', 'Families booked with a price already · فيه عيلات حجزت بسعر بالفعل', 409)
    await tx.event.update({ where: { id: eventId }, data: { payPartnerId: partnerId } })
  })
  return eventPartners(user, eventId)
}

/** 1-5 after the event (S1236); each side writes its own, and may correct it. */
export async function ratePartner(user: Who, eventId: string, partnerId: string, input: unknown) {
  office(user)
  const e = await eventFor(user, eventId)
  if (e.status !== 'DONE') throw new EventsError('NOT_YET', 'Rate it after the event is closed · قيّمه بعد قفل الفعالية', 409)
  const v = ratingSchema.parse(input)
  const n = await prisma.eventPartner.updateMany({ where: { eventId, partnerId }, data: { ourRating: v.rating, ourNote: v.note || null } })
  if (!n.count) throw new EventsError('NOT_FOUND', 'Partner not found · الشريك مش موجود', 404)
  return eventPartners(user, eventId)
}

/** The partner's own people (its managers and coordinators), when it has accounts. */
export async function tellPartner(partnerId: string, m: { title: string; titleAr: string; message: string; messageAr: string }, relatedId?: string) {
  const { notifyUsers } = await import('@/lib/notifications/events')
  const people = await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', isActive: true, partnerRole: { in: ['MANAGER', 'COORDINATOR'] } }, select: { id: true } })
  if (people.length) await notifyUsers(people.map((p) => p.id), 'PARTNER_REQUEST', { ...m, relatedId: relatedId ?? partnerId })
  return people.length
}

/** S1400: after the closing, each partner hears its own numbers and is asked to rate us (once). */
export async function thankPartners(e: Full) {
  const rows = await prisma.eventPartner.findMany({ where: { eventId: e.id }, select: { id: true, partnerId: true } })
  for (const r of rows) {
    if (await prisma.notification.count({ where: { relatedId: `EPT:${r.id}` } })) continue
    const f = await shareFacts(e.id, r.partnerId, e.payPartnerId === r.partnerId)
    const en = f.booked ? `${f.booked} children came through you and ${f.brought} of them attended.` : `${f.came} children attended.`
    const ar = f.booked ? `جالنا عن طريقكم ${f.booked} طفل، وحضر منهم ${f.brought}.` : `حضر ${f.came} طفل.`
    await tellPartner(r.partnerId, { title: `Thank you: ${e.titleEn}`, titleAr: `شكرًا: ${e.titleAr}`, message: `${en} How was it with us? Rate it on the Events screen.`, messageAr: `${ar} الشغل معانا كان إزاي؟ قيّمونا من شاشة الفعاليات.` }, `EPT:${r.id}`)
  }
}

/** Daily: S1397 kept seats end in 2 days and some are still free → the partner hears it (or our team, when it has no accounts);
 *  S1400 a partner that did not rate us 3 days after the closing is asked once more. Each message once. */
export async function partnerSweep(now = new Date()) {
  const today = cairoToday(), soon = addDays(today, 2)
  const { notifyUsers } = await import('@/lib/notifications/events')
  const held = await prisma.eventPartner.findMany({ where: { seats: { gt: 0 }, holdUntil: soon, event: { status: 'PUBLISHED' } }, include: { event: { select: { id: true, titleEn: true, titleAr: true, managerUserId: true, createdById: true } } } })
  let seats = 0, rate = 0
  for (const r of held) {
    const key = `EPS:${r.id}`
    if (await prisma.notification.count({ where: { relatedId: key } })) continue
    const used = await prisma.eventAttendee.count({ where: { eventId: r.eventId, kind: 'CHILD', booking: { status: 'CONFIRMED', channel: { startsWith: `PARTNER:${r.partnerId}` } } } })
    const left = (r.seats ?? 0) - used
    if (left <= 0) continue
    const day = soon.split('-').reverse().join('/')
    const told = await tellPartner(r.partnerId, { title: `${left} kept seats left: ${r.event.titleEn}`, titleAr: `فاضل لكم ${left} مقعد: ${r.event.titleAr}`, message: `They are kept for you until ${day}; after that anyone can book them. Send your link to your families.`, messageAr: `محجوزين لكم لحد ${day}، وبعدها أي حد يقدر يحجزهم. ابعتوا اللينك للعيلات عندكم.` }, key)
    if (!told) {
      const name = (await prisma.partner.findUnique({ where: { id: r.partnerId }, select: { name: true } }))?.name ?? ''
      await notifyUsers([r.event.managerUserId ?? r.event.createdById], 'EVENT_TEAM', { title: `Remind ${name}: ${left} kept seats end ${day}`, titleAr: `فكّر ${name}: ${left} مقعد محجوز ليهم بيخلصوا ${day}`, message: r.event.titleEn, messageAr: r.event.titleAr, relatedId: key })
    }
    seats++
  }
  const from = new Date(now.getTime() - 10 * 86_400_000), to = new Date(now.getTime() - 3 * 86_400_000)
  const quiet = await prisma.eventPartner.findMany({ where: { theirRating: null, event: { status: 'DONE', closedAt: { gte: from, lte: to } } }, include: { event: { select: { titleEn: true, titleAr: true } } } })
  for (const r of quiet) {
    const key = `EPR:${r.id}`
    if (await prisma.notification.count({ where: { relatedId: key } })) continue
    if (await tellPartner(r.partnerId, { title: `One minute: how was ${r.event.titleEn}?`, titleAr: `دقيقة واحدة: ${r.event.titleAr} كانت إزاي؟`, message: 'Rate us on the Events screen: it helps us do better next time.', messageAr: 'قيّمونا من شاشة الفعاليات: ده بيساعدنا نعمل أحسن المرة الجاية.' }, key)) rate++
  }
  return { seats, rate }
}

// ── into the partner's statement (S1230) ────────────────────────────────────

/** Closed events up to `to` (YYYY-MM-DD) whose money is in no other statement. */
export async function statementEvents(partnerId: string, to: string, statementId: string | null) {
  const rows = await prisma.eventPartner.findMany({
    where: { partnerId, OR: [{ statementId: null }, ...(statementId ? [{ statementId }] : [])], event: { status: 'DONE', days: { none: { date: { gt: to } } } } },
    select: { id: true, eventId: true, pieces: true, event: { select: { titleEn: true, titleAr: true, payPartnerId: true } } }, orderBy: { createdAt: 'asc' },
  })
  const ids: string[] = [], lines: { label: string; labelAr: string; quantity: number; rate: number; amount: number; payer: 'TECHNOVA' | 'PARTNER' }[] = []
  let balance = 0
  for (const r of rows) {
    const pieces = piecesOf(r.pieces), own = r.event.payPartnerId === partnerId
    if (!pieces.length) continue
    const s = eventShare(pieces, await shareFacts(r.eventId, partnerId, own), own)
    ids.push(r.id)
    balance += s.balance
    for (const l of s.lines) lines.push({ label: `Event «${r.event.titleEn}»: ${l.label}`, labelAr: `فعالية «${r.event.titleAr}»: ${l.labelAr}`, quantity: l.quantity, rate: l.rate, amount: l.amount, payer: l.payer })
  }
  return { ids, lines, balance: r2(balance) }
}
/** Ties the events to the statement; returns how many are its own now. */
export async function claimEvents(ids: string[], statementId: string) {
  if (!ids.length) return 0
  await prisma.eventPartner.updateMany({ where: { id: { in: ids }, statementId: null }, data: { statementId } })
  return prisma.eventPartner.count({ where: { id: { in: ids }, statementId } })
}
/** Partners with closed events waiting for a statement and no running deal (a deal's own statement takes them with it). */
export async function partnersToSettle(to: string, partnerId?: string) {
  const rows = await prisma.eventPartner.findMany({ where: { statementId: null, ...(partnerId ? { partnerId } : {}), event: { status: 'DONE', days: { none: { date: { gt: to } } } } }, select: { partnerId: true, pieces: true } })
  const ids = [...new Set(rows.filter((r) => piecesOf(r.pieces).length).map((r) => r.partnerId))]
  if (!ids.length) return []
  const deals = new Set((await prisma.partnerDeal.findMany({ where: { partnerId: { in: ids }, isActive: true, OR: [{ validTo: null }, { validTo: { gte: new Date(`${to}T00:00:00Z`) } }] }, select: { partnerId: true } })).map((d) => d.partnerId))
  return ids.filter((i) => !deals.has(i))
}
