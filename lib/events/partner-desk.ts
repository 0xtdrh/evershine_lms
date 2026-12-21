/**
 * Events batch 4 — the partners' desk: logos (S1232), proposals from the portal (S1235), the sign-up link of a new partner (S1250),
 * the places directory (S1246), the partner's file and score (S1236, S1237, S1249), and a private event's price offer (S1234).
 * What a partner itself sees is in ./partner-portal.ts. Pure rules: ./partner-rules.ts.
 */
import { createHash, randomBytes } from 'crypto'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import { allowsCampus, loadPlaces, type Who } from '@/lib/places/server'
import { EventsError, createEvent, dayLine, eventFor, firstDay } from './engine'
import { logosOf, partnerSettings, shareFacts, tellPartner } from './partners'
import { LOGO_MAX, candidateStarts, clashes, eventShare, freeTimesOf, inviteSchema, logoMime, partnerScore, scoreWhy, piecesOf, placeIsFree, rolesOf, signUpSchema, venueSchema } from './partner-rules'

const num = (v: unknown) => Number(v ?? 0)
const DAY = 86_400_000
const office = (u: Who) => { if (u.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403) }
const boss = (u: Who) => checkPermission(u.role as never, 'events', 'approve')
const needBoss = (u: Who) => { if (!boss(u)) throw new EventsError('FORBIDDEN', 'A manager decides · المسؤول هو اللي يقرر', 403) }
/** Who answers partners: the managers of everything. */
async function tellBosses(m: { title: string; titleAr: string; message: string; messageAr: string }) {
  const { notifyUsers } = await import('@/lib/notifications/events')
  const people = await prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN'] } }, select: { id: true } })
  await notifyUsers(people.map((p) => p.id), 'PARTNER_REQUEST', m)
}

// ── logos ───────────────────────────────────────────────────────────────────

function readLogo(base64: string) {
  const b = Buffer.from(base64.replace(/^data:[^,]*,/, ''), 'base64'), mime = logoMime(b)
  if (!mime) throw new EventsError('LOGO', 'The logo is a PNG, JPG or WebP picture · اللوجو صورة PNG أو JPG أو WebP')
  if (b.length > LOGO_MAX) throw new EventsError('LOGO', 'The logo is bigger than 1 MB · اللوجو أكبر من 1 ميجا')
  return { mime, data: b }
}
export async function saveLogo(partnerId: string, base64: string | null) {
  if (!(await prisma.partner.count({ where: { id: partnerId } }))) throw new EventsError('NOT_FOUND', 'Partner not found · الشريك مش موجود', 404)
  if (!base64) await prisma.partnerLogo.deleteMany({ where: { partnerId } })
  else { const l = readLogo(base64); await prisma.partnerLogo.upsert({ where: { partnerId }, create: { partnerId, ...l }, update: l }) }
  return { logo: (await logosOf([partnerId])).get(partnerId) ?? null }
}

// ── proposals (S1235) ───────────────────────────────────────────────────────

export async function proposals(user: Who) {
  office(user)
  const rows = await prisma.eventProposal.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
  const [partners, templates] = await Promise.all([
    prisma.partner.findMany({ where: { id: { in: rows.map((r) => r.partnerId) } }, select: { id: true, name: true, contactPhone: true, places: { select: { id: true }, take: 1 } } }),
    prisma.eventTemplate.findMany({ where: { id: { in: rows.map((r) => r.templateId).filter((x): x is string => !!x) } }, select: { id: true, titleEn: true, titleAr: true } }),
  ])
  return rows.sort((a, b) => Number(b.status === 'NEW') - Number(a.status === 'NEW')).map((r) => {
    const p = partners.find((x) => x.id === r.partnerId), t = templates.find((x) => x.id === r.templateId)
    return {
      id: r.id, partner: p?.name ?? '—', partnerId: r.partnerId, phone: p?.contactPhone ?? null, campusId: p?.places[0]?.id ?? null, template: t ? { en: t.titleEn, ar: t.titleAr } : null,
      title: r.title, date: r.date, children: r.children, idea: r.idea, status: r.status, reply: r.reply, eventId: r.eventId, at: r.createdAt.toISOString(),
    }
  })
}
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const decideSchema = z.object({
  accept: z.boolean(), reply: z.string().trim().max(500).nullish(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(), start: hm.nullish(), end: hm.nullish(), campusId: z.string().max(40).nullish(), address: z.string().trim().max(300).nullish(),
})
/** Accepting makes a DRAFT event (from the template it picked, or an empty workshop) with the partner in it; nothing is published by itself. */
export async function decideProposal(user: Who, id: string, input: unknown) {
  office(user); needBoss(user)
  const v = decideSchema.parse(input)
  const r = await prisma.eventProposal.findUnique({ where: { id } })
  if (!r) throw new EventsError('NOT_FOUND', 'Request not found · الطلب مش موجود', 404)
  if (!v.accept && !v.reply) throw new EventsError('REPLY', 'Write why, so the partner knows · اكتب السبب عشان الشريك يعرف')
  const date = v.date || r.date
  if (v.accept && (!date || !v.start || !v.end || v.end <= v.start || (!v.campusId && !v.address))) throw new EventsError('INVALID', 'Choose the day, the time and the place · اختار اليوم والميعاد والمكان')
  if (v.accept && date! < cairoToday()) throw new EventsError('DATE', 'That day has passed · اليوم ده فات')
  // the first answer wins (two managers at the same moment)
  const won = await prisma.eventProposal.updateMany({ where: { id, status: 'NEW' }, data: { status: v.accept ? 'ACCEPTED' : 'DECLINED', reply: v.reply || null, decidedById: user.id, decidedAt: new Date() } })
  if (!won.count) throw new EventsError('DONE', 'Answered already · اترد عليه قبل كده', 409)
  let eventId: string | null = null
  if (v.accept) {
    try {
      const place = v.campusId ? { placeKind: (await prisma.campus.count({ where: { id: v.campusId, kind: 'PARTNER' } })) ? ('PARTNER' as const) : ('BRANCH' as const), campusId: v.campusId } : { placeKind: 'OUTSIDE' as const, address: v.address }
      const tpl = r.templateId ? await prisma.eventTemplate.findFirst({ where: { id: r.templateId, status: { not: 'ARCHIVED' } }, select: { id: true } }) : null
      eventId = tpl
        ? (await (await import('./template-engine')).makeFromTemplate(user, tpl.id, { ...place, date: date!, start: v.start!, seats: r.children ?? null })).id
        : (await createEvent(user, { kind: 'WORKSHOP', titleEn: r.title, titleAr: r.title, descriptionAr: r.idea, ...place, maxSeats: r.children ?? 20, days: [{ date, start: v.start, end: v.end }] })).id
      await prisma.eventPartner.create({ data: { eventId, partnerId: r.partnerId, roles: v.campusId && place.placeKind === 'PARTNER' ? ['VENUE', 'CO_HOST'] : ['CO_HOST'], createdById: user.id } })
      await prisma.eventProposal.update({ where: { id }, data: { eventId } })
    } catch (err) {
      // no event came out of it: the request waits for an answer again
      if (!eventId) await prisma.eventProposal.update({ where: { id }, data: { status: 'NEW', reply: null, decidedById: null, decidedAt: null } })
      throw err
    }
  }
  await tellPartner(r.partnerId, v.accept
    ? { title: `Agreed: ${r.title}`, titleAr: `اتوافق: ${r.title}`, message: v.reply || 'We are preparing it. It is on your Events screen.', messageAr: v.reply || 'بنجهّزها، وهتلاقيها في شاشة الفعاليات عندك.' }
    : { title: `Not this time: ${r.title}`, titleAr: `مش المرة دي: ${r.title}`, message: v.reply!, messageAr: v.reply! })
  return { status: v.accept ? 'ACCEPTED' : 'DECLINED', eventId }
}
export const proposalsToAnswer = async () => (await prisma.eventProposal.count({ where: { status: 'NEW' } })) + (await prisma.eventPartnerInvite.count({ where: { status: 'FILLED' } }))

// ── the sign-up link of a new partner (S1250) ───────────────────────────────

const sha = (t: string) => createHash('sha256').update(t).digest('hex')
const INVITE_DAYS = 14
export async function makeInvite(user: Who, input: unknown, origin: string) {
  office(user)
  const v = inviteSchema.parse(input)
  if (v.eventId) await eventFor(user, v.eventId)
  const token = randomBytes(18).toString('base64url')
  const row = await prisma.eventPartnerInvite.create({ data: { tokenHash: sha(token), name: v.name, roles: v.roles, eventId: v.eventId || null, expiresAt: new Date(Date.now() + INVITE_DAYS * DAY), createdById: user.id } })
  // only its hash is kept, so the link is shown this one time
  return { id: row.id, link: `${origin}/ep/${token}`, days: INVITE_DAYS }
}
type SignUp = z.infer<typeof signUpSchema>
export async function invites(user: Who) {
  office(user)
  const rows = await prisma.eventPartnerInvite.findMany({ orderBy: { createdAt: 'desc' }, take: 60, select: { id: true, name: true, roles: true, status: true, data: true, logoMime: true, eventId: true, partnerId: true, expiresAt: true, filledAt: true } })
  const ev = new Map((await prisma.event.findMany({ where: { id: { in: rows.map((r) => r.eventId).filter((x): x is string => !!x) } }, select: { id: true, titleEn: true, titleAr: true } })).map((e) => [e.id, { en: e.titleEn, ar: e.titleAr }]))
  return rows.map((r) => ({
    id: r.id, name: r.name, roles: rolesOf(r.roles), status: r.status === 'OPEN' && r.expiresAt < new Date() ? 'EXPIRED' : r.status, data: (r.data as SignUp | null) ?? null, hasLogo: !!r.logoMime,
    event: r.eventId ? ev.get(r.eventId) ?? null : null, partnerId: r.partnerId, filledAt: r.filledAt?.toISOString() ?? null,
  }))
}
const openInvite = async (token: string) => {
  const r = await prisma.eventPartnerInvite.findUnique({ where: { tokenHash: sha(token) }, select: { id: true, name: true, roles: true, status: true, eventId: true, expiresAt: true } })
  if (!r) throw new EventsError('NOT_FOUND', 'This link was not found · اللينك ده مش موجود', 404)
  return r
}
export async function publicInvite(token: string) {
  const r = await openInvite(token)
  const e = r.eventId ? await prisma.event.findUnique({ where: { id: r.eventId }, select: { titleEn: true, titleAr: true, days: true } }) : null
  return { name: r.name, roles: rolesOf(r.roles), state: r.status !== 'OPEN' ? 'SENT' : r.expiresAt < new Date() ? 'EXPIRED' : 'OPEN', event: e && { title: { en: e.titleEn, ar: e.titleAr }, when: { en: dayLine(e as never, false), ar: dayLine(e as never, true) } } }
}
export async function fillInvite(token: string, input: unknown) {
  const { logo, ...v } = signUpSchema.parse(input)
  const r = await openInvite(token)
  const file = logo ? readLogo(logo) : null
  const won = await prisma.eventPartnerInvite.updateMany({ where: { id: r.id, status: 'OPEN', expiresAt: { gt: new Date() } }, data: { status: 'FILLED', filledAt: new Date(), data: v, ...(file && { logo: file.data, logoMime: file.mime }) } })
  if (!won.count) throw new EventsError('CLOSED', 'This link was used already or has ended: ask us for a new one · اللينك ده اتستخدم أو انتهى: اطلب مننا واحد جديد', 409)
  await tellBosses({ title: `A new event partner: ${v.name}`, titleAr: `شريك فعاليات جديد: ${v.name}`, message: `${v.contactName} filled the form. Look at it and answer.`, messageAr: `${v.contactName} ملا البيانات. راجعها ووافق.` }).catch((err) => console.warn('[EVENT_PARTNER_INVITE]', err))
  return { ok: true }
}
/** Accept = a partner of events only (no place, no deal), or joined to one with the same name; it enters the event it was invited to. */
export async function decideInvite(user: Who, id: string, accept: boolean) {
  office(user); needBoss(user)
  const r = await prisma.eventPartnerInvite.findUnique({ where: { id } })
  if (!r) throw new EventsError('NOT_FOUND', 'Not found · مش موجود', 404)
  if (r.status === 'ACCEPTED' || r.status === 'DECLINED') throw new EventsError('DONE', 'Answered already · اترد عليه قبل كده', 409)
  if (accept && r.status !== 'FILLED') throw new EventsError('STATE', 'They did not fill it yet · لسه ماملاش البيانات', 409)
  const won = await prisma.eventPartnerInvite.updateMany({ where: { id, status: accept ? 'FILLED' : { in: ['OPEN', 'FILLED'] } }, data: { status: accept ? 'ACCEPTED' : 'DECLINED' } })
  if (!won.count) throw new EventsError('DONE', 'Answered already · اترد عليه قبل كده', 409)
  if (!accept) return { partnerId: null }
  try {
    const d = r.data as SignUp
    const old = await prisma.partner.findFirst({ where: { name: d.name.trim() }, select: { id: true } })
    let partnerId = old?.id ?? null
    if (!partnerId) {
      const s = await (await import('@/lib/partners/engine')).savePartner(user.id, null, { name: d.name, kind: 'OTHER', contactName: d.contactName, contactPhone: d.phone, contactEmail: d.email || null, address: d.address, notes: d.note } as never)
      if (!s.ok) throw new EventsError('PARTNER', (s as { message?: string }).message ?? 'The partner could not be saved · الشريك مااتحفظش', 409)
      partnerId = s.value.id
      await prisma.partner.update({ where: { id: partnerId }, data: { coops: ['EVENTS'] } })
    }
    if (r.logo && r.logoMime && !(await prisma.partnerLogo.count({ where: { partnerId } }))) await prisma.partnerLogo.create({ data: { partnerId, mime: r.logoMime, data: r.logo } })
    if (r.eventId && (await prisma.event.count({ where: { id: r.eventId } }))) await prisma.eventPartner.upsert({ where: { eventId_partnerId: { eventId: r.eventId, partnerId } }, create: { eventId: r.eventId, partnerId, roles: r.roles as Prisma.InputJsonValue, createdById: user.id }, update: {} })
    await prisma.eventPartnerInvite.update({ where: { id }, data: { partnerId } })
    return { partnerId, joined: !!old }
  } catch (err) {
    await prisma.eventPartnerInvite.update({ where: { id }, data: { status: 'FILLED' } })
    throw err
  }
}

// ── the places directory (S1246) ────────────────────────────────────────────

export async function venues(user: Who) {
  office(user)
  const p = await loadPlaces(user)
  const rows = await prisma.campus.findMany({ where: { isActive: true, ...(p.all ? {} : { id: { in: p.campusIds } }) }, orderBy: [{ kind: 'asc' }, { name: 'asc' }], select: { id: true, name: true, kind: true, address: true, eventSeats: true, eventTools: true, freeTimes: true } })
  const used = await prisma.event.groupBy({ by: ['campusId'], where: { campusId: { in: rows.map((r) => r.id) }, status: { in: ['PUBLISHED', 'DONE'] } }, _count: { _all: true } })
  return rows.map((r) => ({ ...r, freeTimes: freeTimesOf(r.freeTimes), events: used.find((u) => u.campusId === r.id)?._count._all ?? 0 }))
}
async function placeOf(user: Who, campusId: string) {
  if (!allowsCampus(await loadPlaces(user), campusId)) throw new EventsError('FORBIDDEN', 'Not one of your places · مش من أماكنك', 403)
}
export async function saveVenue(user: Who, campusId: string, input: unknown) {
  office(user); await placeOf(user, campusId)
  const v = venueSchema.parse(input)
  const n = await prisma.campus.updateMany({ where: { id: campusId }, data: { eventSeats: v.eventSeats, eventTools: v.eventTools || null, freeTimes: v.freeTimes as unknown as Prisma.InputJsonValue } })
  if (!n.count) throw new EventsError('NOT_FOUND', 'Place not found · المكان مش موجود', 404)
  return venues(user)
}
export const checkSchema = z.object({ campusId: z.string().min(1).max(40), days: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: hm, end: hm })).min(1).max(60), seats: z.number().int().nullish(), eventId: z.string().max(40).nullish() })
/** Is the place right for these days? Groups at the same time, another event, outside its free times, more children than it holds. Warnings only. */
export async function checkVenue(user: Who, input: unknown) {
  const v = checkSchema.parse(input)
  await placeOf(user, v.campusId)
  const c = await prisma.campus.findUnique({ where: { id: v.campusId }, select: { eventSeats: true, freeTimes: true } })
  const groups = await prisma.classSection.findMany({ where: { campusId: v.campusId, status: 'ACTIVE', kind: { not: 'RECORDED' } }, select: { id: true, campusId: true, className: true, sectionName: true, scheduleSlots: true } })
  const others = await prisma.event.findMany({ where: { campusId: v.campusId, status: { in: ['DRAFT', 'PUBLISHED'] }, ...(v.eventId ? { id: { not: v.eventId } } : {}), days: { some: { date: { in: v.days.map((d) => d.date) } } } }, select: { titleEn: true, titleAr: true, days: true } })
  const { slotsOnDate } = await import('@/lib/groups/calendar-exceptions')
  const free = freeTimesOf(c?.freeTimes), out: { date: string | null; en: string; ar: string }[] = []
  if (c?.eventSeats && v.seats && v.seats > c.eventSeats) out.push({ date: null, en: `The place holds ${c.eventSeats} children`, ar: `المكان بيشيل ${c.eventSeats} طفل` })
  for (const d of v.days) {
    if (placeIsFree(free, new Date(`${d.date}T12:00:00Z`).getUTCDay(), d.start, d.end) === false) out.push({ date: d.date, en: 'Outside the free times written for the place', ar: 'برّه الأوقات الفاضية المكتوبة للمكان' })
    const slots = await slotsOnDate(groups as never, d.date)
    const same = clashes(groups.flatMap((g) => (slots.get(g.id) ?? []).map((s) => ({ name: `${g.className} ${g.sectionName}`.trim(), time: s.time }))), d.start, d.end)
    if (same.length) out.push({ date: d.date, en: `Groups at the same time: ${same.map((s) => `${s.name} (${s.time})`).join(', ')}`, ar: `فيه جروبات في نفس الوقت: ${same.map((s) => `${s.name} (${s.time})`).join('، ')}` })
    for (const o of others) if (o.days.some((x) => x.date === d.date && x.start < d.end && x.end > d.start)) out.push({ date: d.date, en: `Another event: ${o.titleEn}`, ar: `فعالية تانية: ${o.titleAr}` })
  }
  return out
}

/** S1398: free days and times for a partner's proposal at one place (or anywhere when none): no group, no other event,
 *  inside the place's free times; from the day it asked for (or in 3 days) for 3 weeks. At most 6. */
export async function suggestTimes(user: Who, proposalId: string, campusId?: string | null) {
  office(user)
  const r = await prisma.eventProposal.findUnique({ where: { id: proposalId }, select: { date: true, templateId: true } })
  if (!r) throw new EventsError('NOT_FOUND', 'Request not found · الطلب مش موجود', 404)
  let minutes = 120
  if (r.templateId) {
    const t = await prisma.eventTemplate.findUnique({ where: { id: r.templateId }, select: { body: true } })
    const { bandsOf, minutesOf } = await import('./template-rules')
    const pieces = ((t?.body as { pieces?: never[] } | null)?.pieces ?? []) as Parameters<typeof minutesOf>[0]
    if (pieces.length) minutes = Math.max(30, ...bandsOf(pieces).map((b) => minutesOf(pieces, b as never)))
  }
  if (campusId) await placeOf(user, campusId)
  const c = campusId ? await prisma.campus.findUnique({ where: { id: campusId }, select: { freeTimes: true } }) : null
  const free = freeTimesOf(c?.freeTimes)
  const groups = campusId ? await prisma.classSection.findMany({ where: { campusId, status: 'ACTIVE', kind: { not: 'RECORDED' } }, select: { id: true, campusId: true, className: true, sectionName: true, scheduleSlots: true } }) : []
  const { slotsOnDate } = await import('@/lib/groups/calendar-exceptions')
  const today = cairoToday()
  const plus = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
  const from = r.date && r.date > today ? r.date : plus(today, 3)
  const dates = Array.from({ length: 21 }, (_, i) => plus(from, i))
  const others = campusId ? await prisma.event.findMany({ where: { campusId, status: { in: ['DRAFT', 'PUBLISHED'] }, days: { some: { date: { in: dates } } } }, select: { days: { select: { date: true, start: true, end: true } } } }) : []
  const out: { date: string; start: string; end: string }[] = []
  for (const date of dates) {
    const tries = candidateStarts(free, new Date(`${date}T12:00:00Z`).getUTCDay(), minutes)
    if (!tries.length) continue
    const slots = groups.length ? await slotsOnDate(groups as never, date) : new Map()
    const sessions = groups.flatMap((g) => ((slots.get(g.id) ?? []) as { time: string }[]).map((s) => ({ name: g.className, time: s.time })))
    const ok = tries.find((x) => !clashes(sessions, x.start, x.end).length && !others.some((o) => o.days.some((d) => d.date === date && d.start < x.end && d.end > x.start)))
    if (ok) out.push({ date, ...ok })
    if (out.length >= 6) break
  }
  return { minutes, times: out }
}

// ── the partner's file and score ────────────────────────────────────────────

/** One partner's events: what it did, brought and earned (the partner page); `money` only for who sees the partners' money. */
export async function partnerFile(partnerId: string, money: boolean) {
  const rows = await prisma.eventPartner.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 100, include: { event: { select: { id: true, titleEn: true, titleAr: true, status: true, payPartnerId: true, days: { select: { date: true }, orderBy: { date: 'asc' }, take: 1 } } } } })
  const statements = new Map((await prisma.partnerStatement.findMany({ where: { id: { in: rows.map((r) => r.statementId).filter((x): x is string => !!x) } }, select: { id: true, number: true } })).map((s) => [s.id, s.number]))
  const events = []
  for (const r of rows) {
    const own = r.event.payPartnerId === partnerId, f = await shareFacts(r.eventId, partnerId, own), pieces = piecesOf(r.pieces)
    events.push({
      id: r.event.id, title: { en: r.event.titleEn, ar: r.event.titleAr }, date: r.event.days[0]?.date ?? null, status: r.event.status, roles: rolesOf(r.roles), brought: f.brought, booked: f.booked, came: f.came,
      balance: money && pieces.length && r.event.status !== 'CANCELLED' ? eventShare(pieces, f, own).balance : null, statement: money && r.statementId ? statements.get(r.statementId) ?? null : null,
      ourRating: r.ourRating, theirRating: r.theirRating, theirNote: r.theirNote,
    })
  }
  return { logo: (await logosOf([partnerId])).get(partnerId) ?? null, events, ...((await scores([partnerId])).get(partnerId) ?? { score: null, why: [], brought: 0 }) }
}
async function scores(ids: string[]) {
  const rows = await prisma.eventPartner.findMany({ where: { partnerId: { in: ids } }, select: { partnerId: true, ourRating: true, eventId: true, event: { select: { status: true } } } })
  const old = new Date(Date.now() - 30 * DAY)
  const late = await prisma.partnerStatement.groupBy({ by: ['partnerId'], where: { partnerId: { in: ids }, status: { in: ['APPROVED', 'PARTIAL'] }, totalDue: { gt: 0 }, approvedAt: { lt: old } }, _count: { _all: true } })
  const out = new Map<string, { score: number | null; why: ReturnType<typeof scoreWhy>; brought: number }>()
  for (const id of ids) {
    const mine = rows.filter((r) => r.partnerId === id)
    const brought = await prisma.eventAttendee.count({ where: { kind: 'CHILD', checkins: { some: {} }, booking: { status: 'CONFIRMED', channel: { startsWith: `PARTNER:${id}` } } } })
    const f = { events: mine.filter((r) => r.event.status === 'DONE').length, cancelled: mine.filter((r) => r.event.status === 'CANCELLED').length, ratings: mine.map((r) => r.ourRating).filter((x): x is number => !!x), lateStatements: late.find((l) => l.partnerId === id)?._count._all ?? 0, brought }
    out.set(id, { score: partnerScore(f), why: scoreWhy(f), brought })
  }
  return out
}
/** S1249: for our team only; a partner never sees it. */
export async function ranking(user: Who) {
  office(user)
  const rows = await prisma.eventPartner.findMany({ where: { event: { status: { not: 'DRAFT' } } }, select: { partnerId: true, event: { select: { id: true, status: true } } } })
  const ids = [...new Set(rows.map((r) => r.partnerId))]
  const [partners, score, logos] = await Promise.all([prisma.partner.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }), scores(ids), logosOf(ids)])
  const out = []
  for (const id of ids) {
    const s = score.get(id)
    const brought = s?.brought ?? 0
    out.push({ id, name: partners.find((p) => p.id === id)?.name ?? '—', logo: logos.get(id) ?? null, events: rows.filter((r) => r.partnerId === id && r.event.status === 'DONE').length, coming: rows.filter((r) => r.partnerId === id && r.event.status === 'PUBLISHED').length, brought, score: s?.score ?? null, why: s?.why ?? [] })
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.brought - a.brought)
}
export async function desk(user: Who) {
  return { proposals: await proposals(user), invites: await invites(user), ranking: await ranking(user), packs: boss(user) ? (await partnerSettings()).packs : null, reportPhotos: boss(user) ? (await partnerSettings()).reportPhotos : null, boss: boss(user) }
}

// ── the price offer of a private event (S1234) ──────────────────────────────

const quotable = async (user: Who, eventId: string) => {
  const e = await eventFor(user, eventId)
  const h = await prisma.eventHost.findUnique({ where: { eventId } })
  if (!h || h.kind === 'FAMILY') throw new EventsError('NO_HOST', 'An offer is for a private event of a body (a school, a company…) · العرض للفعالية الخاصة بجهة (مدرسة، شركة…)', 409)
  return { e, h }
}
/** Makes (or renews) the offer and its link; the body answers on the page, and a yes agrees the event by itself. */
export async function quoteHost(user: Who, eventId: string, origin: string) {
  office(user)
  if (!checkPermission(user.role as never, 'events', 'update')) throw new EventsError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  const { e, h } = await quotable(user, eventId)
  if (h.number) throw new EventsError('DONE', 'It is agreed already · اتفقنا عليها بالفعل', 409)
  if (num(h.amount) <= 0) throw new EventsError('AMOUNT', 'Write the price first · اكتب السعر الأول')
  if (!h.phone) throw new EventsError('PHONE', 'Write the mobile of the contact first · اكتب موبايل المسؤول الأول')
  if (firstDay(e).date < cairoToday()) throw new EventsError('DATE', 'The day has passed · اليوم فات', 409)
  const { touchContact } = await import('@/lib/crm/engine')
  const { saveQuote, sendQuote } = await import('@/lib/crm/bodies-engine')
  const contactId = h.crmContactId ?? (await touchContact({ kind: h.kind === 'SCHOOL' ? 'SCHOOL' : 'COMPANY', name: h.contactName || h.name, orgName: h.name, phone: h.phone, campusId: e.campusId, source: `EVENT:${e.slug}` } as never))
  if (!contactId) throw new EventsError('CRM', 'The customer file could not be made: check the mobile · ملف العميل مااتعملش: راجع الموبايل', 409)
  const old = h.quoteId ? await prisma.crmQuote.findUnique({ where: { id: h.quoteId }, select: { id: true, status: true, contactId: true } }) : null
  const reuse = old && old.contactId === contactId && !['ACCEPTED', 'DECLINED'].includes(old.status) ? old.id : null
  const quoteId = await saveQuote(user as never, contactId, reuse, { title: e.titleAr, lines: [{ desc: `${e.titleAr} — ${dayLine(e, true)}`, qty: 1, price: num(h.amount) }], discount: 0, validUntil: firstDay(e).date, note: h.note ?? e.descriptionAr } as never)
  await prisma.eventHost.update({ where: { eventId }, data: { quoteId, crmContactId: contactId } })
  return sendQuote(user as never, contactId, quoteId, origin)
}
/** From the offer page: «I accept» agrees the event (its number comes out, a draft is published) as the person who made it. */
export async function quoteAnswered(quoteId: string, accepted: boolean) {
  const h = await prisma.eventHost.findFirst({ where: { quoteId }, select: { eventId: true, number: true, createdById: true, name: true, event: { include: { days: true } } } })
  if (!h) return
  const e = h.event
  const { notifyUsers } = await import('@/lib/notifications/events')
  let done = false
  if (accepted && !h.number && ['DRAFT', 'PUBLISHED'].includes(e.status) && e.days.every((d) => d.date >= cairoToday())) {
    try { await (await import('./private')).agree({ id: h.createdById, role: 'SUPER_ADMIN' } as Who, h.eventId); done = true } catch (err) { console.error('[EVENT_QUOTE]', err) }
  }
  await notifyUsers([...new Set([e.managerUserId ?? e.createdById, h.createdById])], 'EVENT_TEAM', accepted
    ? { title: `${h.name} accepted: ${e.titleEn}`, titleAr: `${h.name} وافق: ${e.titleAr}`, message: done ? 'Its document is out and the event is on.' : 'Open the event and agree it.', messageAr: done ? 'الفاتورة طلعت والفعالية اتأكدت.' : 'افتح الفعالية وأكّد الاتفاق.', relatedId: e.id }
    : { title: `${h.name} has notes: ${e.titleEn}`, titleAr: `${h.name} عنده ملاحظات: ${e.titleAr}`, message: 'Open its customer file and call.', messageAr: 'افتح ملف العميل وكلّمه.', relatedId: e.id })
}
