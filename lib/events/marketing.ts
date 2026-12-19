/**
 * Events batch 3 (owner 19/12, docs/design-events.md §16) — the marketing engine: one link per channel and version (S1270,
 * S1257), the posting tasks (S1271) and the «few seats» one (S1272), the offers on a booking, the friend's invitation (S1273),
 * what the public page adds (S1274), the numbers (S1276) and the help-page answer of the event (S1297).
 * Pure rules: ./marketing-rules.ts. Who is invited by itself: ./invites.ts.
 */
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { curriculumMediaUrl } from '@/lib/cloudinary'
import type { Who } from '@/lib/places/server'
import { EventsError, dayLine, eventFor, firstDay, lastDay, takenSeats, type Full } from './engine'
import { photosAllowed } from './guest-passport'
import { seatsLeft, startsAt } from './rules'
import {
  CHANNELS, CHANNEL_NAME, CHANNEL_RE, POST_NAME, addDays, bestOffer, cleanMarketingSettings, earlyOn, faqFor, marketingOf, marketingSchema, marketingSettingsSchema, ownChannel, postPlan, readSrc, results,
  seatState, seatsLine, srcOf, suggestMoments, type Facts, type Marketing, type PostKind, type Variant,
} from './marketing-rules'

const KEY = 'events.marketing'
const num = (v: unknown) => Number(v ?? 0)

export const marketingSettings = async () => cleanMarketingSettings(await getSetting(KEY, {}))
export async function saveMarketingSettings(input: unknown, userId: string) {
  const v = marketingSettingsSchema.parse(input)
  await setSetting(KEY, v, userId)
  return v
}

// ── links: one per channel and version ──────────────────────────────────────

const pathOf = (slug: string, channel: string, variant: Variant) => `/e/${slug}?src=${encodeURIComponent(srcOf(channel, variant))}`
async function linkFor(e: { id: string; slug: string }, channel: string, variant: Variant, label: string | null, userId: string | null) {
  const key = { eventId: e.id, channel, variant }
  const old = await prisma.eventLink.findUnique({ where: { eventId_channel_variant: key } })
  if (old) return old
  const { shortLinkFor } = await import('@/lib/forms/short-links')
  const short = await shortLinkFor(pathOf(e.slug, channel, variant), 'PAGE', e.id, userId)
  return prisma.eventLink.create({ data: { ...key, label, code: short.code } }).catch(async (err) => {
    // two presses at the same moment: the first one stays
    const now = await prisma.eventLink.findUnique({ where: { eventId_channel_variant: key } })
    if (now) return now
    throw err
  })
}
async function ensureLinks(e: { id: string; slug: string; marketing: unknown }, userId: string | null) {
  const have = await prisma.eventLink.findMany({ where: { eventId: e.id } })
  const channels = [...new Set([...CHANNELS, ...have.map((l) => l.channel)])]
  const b = !!marketingOf(e.marketing).versionB?.on
  for (const c of channels) for (const v of (b ? ['A', 'B'] : ['A']) as Variant[]) {
    if (!have.some((l) => l.channel === c && l.variant === v)) await linkFor(e, c, v, have.find((l) => l.channel === c)?.label ?? null, userId)
  }
}

export async function addLink(user: Who, id: string, input: unknown) {
  const v = z.object({ name: z.string().trim().max(80).optional(), partnerId: z.string().max(40).optional() }).parse(input)
  const e = await eventFor(user, id)
  let channel: string, label: string | null
  if (v.partnerId) {
    const p = await prisma.partner.findUnique({ where: { id: v.partnerId }, select: { id: true, name: true } })
    if (!p) throw new EventsError('NOT_FOUND', 'Partner not found · الشريك مش موجود', 404)
    channel = `PARTNER:${p.id}`; label = p.name
  } else {
    label = v.name || null
    if (!label) throw new EventsError('INVALID', 'Write the name of the channel · اكتب اسم القناة')
    channel = ownChannel(label)
    // an Arabic name has no English letters: a short number keeps it apart
    if (channel === 'X-') channel = `X-${(await prisma.eventLink.count({ where: { eventId: id } })) + 1}-${Date.now().toString(36).slice(-4)}`
  }
  if (!CHANNEL_RE.test(channel)) throw new EventsError('INVALID', 'Another name please · اكتب اسم تاني')
  const l = await linkFor(e, channel, 'A', label, user.id)
  if (marketingOf(e.marketing).versionB?.on) await linkFor(e, channel, 'B', label, user.id)
  return { id: l.id, code: l.code }
}
export async function setLinkCost(user: Who, id: string, linkId: string, cost: number) {
  await eventFor(user, id)
  const n = await prisma.eventLink.updateMany({ where: { id: linkId, eventId: id }, data: { cost: new Prisma.Decimal(Math.max(0, Math.min(1_000_000, cost)).toFixed(2)) } })
  if (!n.count) throw new EventsError('NOT_FOUND', 'Link not found · اللينك مش موجود', 404)
  return { cost }
}
/** The public page was opened (once per visitor and tab). */
export async function countView(eventId: string, src: string | null) {
  const s = readSrc(src)
  const n = s ? await prisma.eventLink.updateMany({ where: { eventId, channel: s.channel, variant: s.variant }, data: { views: { increment: 1 } } }) : { count: 0 }
  if (!n.count) await prisma.event.update({ where: { id: eventId }, data: { pageViews: { increment: 1 } } })
}

// ── offers on a booking ─────────────────────────────────────────────────────

/** The family behind an invitation link (its referral code, or a child's passport code). */
export async function inviterOf(channel: string | null | undefined): Promise<{ guardianId: string; name: string } | null> {
  const ref = /^REF:(TN-REF-[A-Z0-9]{1,24})$/i.exec(channel ?? '')
  if (ref) {
    const g = await prisma.guardian.findFirst({ where: { referralCode: ref[1].toUpperCase(), isActive: true }, select: { id: true, firstName: true } })
    return g && { guardianId: g.id, name: g.firstName }
  }
  const gp = /^GP:([A-Z2-9]{8})$/.exec(channel ?? '')
  if (gp) {
    const p = await prisma.guestPassport.findUnique({ where: { inviteCode: gp[1] }, select: { guardianId: true, childName: true } })
    return p?.guardianId ? { guardianId: p.guardianId, name: p.childName.split(' ')[0] } : null
  }
  return null
}
/** A friend = another family that never had a child in a group here. */
async function isNewFriend(channel: string | null | undefined, guardianId: string) {
  const by = await inviterOf(channel)
  if (!by || by.guardianId === guardianId) return null
  const known = await prisma.studentEnrollment.count({ where: { student: { guardians: { some: { id: guardianId } } } } })
  return known ? null : by
}
export async function offerFor(e: { id: string; marketing: unknown }, guardianId: string | null, channel?: string | null) {
  const m = marketingOf(e.marketing)
  const friend = guardianId && /^(REF|GP):/.test(channel ?? '') ? await isNewFriend(channel, guardianId) : null
  const invite = guardianId ? await prisma.eventInvite.findUnique({ where: { eventId_guardianId: { eventId: e.id, guardianId } }, select: { discountPct: true } }) : null
  return bestOffer(m, { today: cairoToday(), friendPct: friend ? m.friendPct ?? (await marketingSettings()).friendPct : 0, winBackPct: invite?.discountPct ?? 0, variant: readSrc(channel)?.variant ?? 'A' })
}
/** The new family is tied to the friend who invited it (the referral itself is made when a child becomes a student). */
export async function keepInviter(channel: string | null | undefined, guardianId: string) {
  if (!/^REF:/i.test(channel ?? '')) return
  if (!(await isNewFriend(channel, guardianId))) return
  await prisma.guardian.updateMany({ where: { id: guardianId, OR: [{ referredBy: null }, { referredBy: '' }] }, data: { referredBy: channel!.slice(4).toUpperCase() } })
}

// ── the posting tasks (S1271, S1272) ────────────────────────────────────────

const postKey = (id: string, kind: string) => `EVENT_POST:${id}:${kind}`
/** A task of the event for the right person, made once (the key). */
export async function eventTask(e: Full, sourceKey: string, title: string, role: string, due: string, o: { userId?: string; high?: boolean; href?: string } = {}) {
  if (await prisma.workTask.findFirst({ where: { sourceKey }, select: { id: true } })) return false
  const { assignee } = await import('./template-engine')
  await prisma.workTask.create({ data: {
    title: title.slice(0, 200), assigneeId: await assignee(role, e.campusId, e.managerUserId || e.createdById), createdById: o.userId ?? e.createdById, dueDate: due, sourceKey, campusId: e.campusId,
    ...(o.high ? { priority: 'HIGH' } : {}), href: o.href ?? `/dashboard/events?id=${e.id}`,
  } })
  return true
}
const postTask = (e: Full, kind: PostKind, due: string, userId: string) => eventTask(e, postKey(e.id, kind), `📣 ${POST_NAME[kind].ar} — ${e.titleAr}`, 'MARKETING', due, { userId, high: kind === 'SEATS' || kind === 'EARLY', href: `/dashboard/events?id=${e.id}&part=MARKETING&post=${kind}` })
/** Makes the plan of an event (missing tasks only), or moves the open ones when its days changed. */
export async function syncPosts(id: string, userId: string, force = false) {
  const e = (await prisma.event.findUnique({ where: { id }, include: { days: true, prices: true, team: true } })) as Full | null
  if (!e || e.status !== 'PUBLISHED' || e.inviteOnly) return 0
  const have = await prisma.workTask.findMany({ where: { sourceKey: { startsWith: postKey(id, '') } }, select: { id: true, sourceKey: true, status: true, dueDate: true } })
  if (!have.length && !force && !(await marketingSettings()).posts) return 0
  let n = 0
  for (const p of postPlan(firstDay(e).date, lastDay(e).date, cairoToday())) {
    const old = have.find((t) => t.sourceKey === postKey(id, p.kind))
    if (!old) { if (await postTask(e, p.kind, p.due, userId)) n++ }
    else if (old.status !== 'DONE' && p.kind !== 'ANNOUNCE' && old.dueDate !== p.due) { await prisma.workTask.update({ where: { id: old.id }, data: { dueDate: p.due } }); n++ }
  }
  return n
}

let lastSweep = 0
/** «Few seats left» and «the early offer ends in two days» become a task once. From the badge poll (10 min apart) and the daily job. */
export async function sweepPosts(now = new Date(), force = false) {
  if (!force && now.getTime() - lastSweep < 600_000) return 0
  lastSweep = now.getTime()
  const s = await marketingSettings()
  if (!s.posts) return 0
  const today = cairoToday(now)
  const rows = (await prisma.event.findMany({ where: { status: 'PUBLISHED', inviteOnly: false, days: { some: { date: { gt: today } } } }, include: { days: true, prices: true, team: true } })) as Full[]
  let n = 0
  for (const e of rows) {
    const m = marketingOf(e.marketing)
    if (e.maxSeats !== null && e.maxSeats > s.seatsAt && seatState(seatsLeft(e.maxSeats, await takenSeats(prisma, e.id)), s.seatsAt, e.waitingList) === 'FEW' && (await postTask(e, 'SEATS', today, e.createdById))) n++
    if (earlyOn(m, today) && m.earlyUntil! <= addDays(today, 2) && (await postTask(e, 'EARLY', today, e.createdById))) n++
  }
  return n
}

export async function afterPublish(user: Who, id: string) {
  await syncPosts(id, user.id)
  const e = await prisma.event.findUnique({ where: { id }, include: { days: true } })
  if (!e || e.inviteOnly) return
  await ensureLinks(e, user.id)
  await helpAnswer(id)
}
/** Cancelled: its open posting and preparation tasks are closed. Ended or cancelled: its answer leaves the help page. */
export async function stopMarketing(id: string, cancelled: boolean) {
  if (cancelled) {
    await prisma.workTask.updateMany({
      where: { status: { not: 'DONE' }, OR: [{ sourceKey: { startsWith: postKey(id, '') } }, { sourceKey: { startsWith: `EVENT_PREP:${id}:` } }] },
      data: { status: 'DONE', doneAt: new Date(), autoClosedAt: new Date() },
    })
  }
  await prisma.helpArticle.updateMany({ where: { key: `EVENT:${id}` }, data: { isActive: false } })
}

// ── the help page (S1297) ───────────────────────────────────────────────────

const faqOf = (e: Full, m: Marketing) => faqFor({
  ageFrom: e.ageFrom, ageTo: e.ageTo, cancelHours: e.cancelHours, waitingList: e.waitingList, photoRule: e.photoRule, online: e.placeKind === 'ONLINE', certificate: e.certificate, paid: e.prices.some((p) => num(p.amount) > 0),
}, m.faq)
/** One answer per event families may see: when, where, how to book and its questions. */
async function helpAnswer(id: string) {
  const e = (await prisma.event.findUnique({ where: { id }, include: { days: true, prices: true, team: true } })) as Full | null
  if (!e || e.status !== 'PUBLISHED' || e.inviteOnly || !e.showPortal) return
  const faq = faqOf(e, marketingOf(e.marketing))
  const body = (ar: boolean) => [`${dayLine(e, ar)}.`, ar ? 'الحجز من صفحة «الفعاليات».' : 'Book from the «Events» page.', '', ...faq.map((f) => (ar ? `• ${f.qAr} ${f.aAr}` : `• ${f.qEn} ${f.aEn}`))].join('\n').slice(0, 4000)
  const data = {
    category: 'SCHEDULE', audience: 'PARENT', isActive: true, sort: 5, questionEn: `Event: ${e.titleEn}`.slice(0, 250), questionAr: `فعالية: ${e.titleAr}`.slice(0, 250), answerEn: body(false), answerAr: body(true),
    keywords: `فعالية, فعاليه, ورشة, حجز, event, ${e.titleAr}, ${e.titleEn}`.slice(0, 1000),
  }
  await prisma.helpArticle.upsert({ where: { key: `EVENT:${id}` }, create: { key: `EVENT:${id}`, ...data }, update: data })
}

// ── photos and words of families ────────────────────────────────────────────

/** Events like this one: the same template, else the same kind. */
const alike = (e: { id: string; templateId: string | null; kind: string }) => ({ status: 'DONE', id: { not: e.id }, inviteOnly: false, ...(e.templateId ? { OR: [{ templateId: e.templateId }, { kind: e.kind }] } : { kind: e.kind }) })
type Img = { publicId?: string; resourceType?: string; format?: string }
/** One chosen photo, only while the family still agrees. */
async function photoOf(key: string): Promise<Img | null> {
  const [id, n] = key.split(':')
  const a = await prisma.eventAttendee.findUnique({ where: { id }, select: { photos: true, event: { select: { photoRule: true } }, booking: { select: { photoConsent: true, termsAt: true } } } })
  if (!a || !photosAllowed(a.event, a.booking)) return null
  const m = ((a.photos as Img[] | null) ?? [])[Number(n)]
  return m?.publicId && m.resourceType === 'image' ? m : null
}
/** The picture itself through our own address (a design on the phone cannot read another site's picture). */
export async function photoResponse(key: string | undefined): Promise<Response> {
  const none = new Response(null, { status: 404 })
  const m = key ? await photoOf(key) : null
  if (!m) return none
  try {
    const r = await fetch(curriculumMediaUrl(m.publicId!, 'image', m.format))
    const type = r.headers.get('content-type') ?? ''
    if (!r.ok || !r.body || !type.startsWith('image/')) return none
    return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=600' } })
  } catch { return none }
}
async function photoChoices(e: Full) {
  const past = await prisma.event.findMany({ where: alike(e), orderBy: { closedAt: 'desc' }, take: 20, select: { id: true, titleAr: true, titleEn: true, photoRule: true, attendees: { where: { kind: 'CHILD', photos: { not: Prisma.DbNull } }, select: { id: true, photos: true, booking: { select: { photoConsent: true, termsAt: true } } } } } })
  return past.flatMap((p) => p.attendees.filter((a) => photosAllowed(p, a.booking)).flatMap((a) => ((a.photos as Img[] | null) ?? []).map((m, i) => ({ key: `${a.id}:${i}`, event: { en: p.titleEn, ar: p.titleAr }, ok: m.resourceType === 'image' })))).filter((x) => x.ok).slice(0, 40).map(({ key, event }) => ({ key, event }))
}
async function words(e: Full, shownOnly: boolean) {
  const rows = await prisma.eventBooking.findMany({
    where: { event: alike(e), rating: { gte: 4 }, ratingNote: { not: null }, reviewOk: true, ...(shownOnly ? { reviewShownAt: { not: null } } : {}) },
    orderBy: { ratedAt: 'desc' }, take: shownOnly ? 6 : 30, select: { id: true, contactName: true, rating: true, ratingNote: true, reviewShownAt: true },
  })
  return rows.filter((r) => r.ratingNote).map((r) => ({ id: r.id, name: r.contactName.trim().split(/\s+/)[0], rating: r.rating!, note: r.ratingNote!, shown: !!r.reviewShownAt }))
}
export async function showWords(user: Who, id: string, bookingId: string, show: boolean) {
  const e = await eventFor(user, id)
  const n = await prisma.eventBooking.updateMany({ where: { id: bookingId, event: alike(e), reviewOk: true }, data: { reviewShownAt: show ? new Date() : null } })
  if (!n.count) throw new EventsError('NOT_FOUND', 'The family did not agree to show its words · العيلة ماوافقتش يظهر رأيها', 404)
  return { show }
}

// ── the kit for the team ────────────────────────────────────────────────────

async function factsOf(e: Full, m: Marketing): Promise<Facts> {
  const s = await marketingSettings()
  const campus = e.campusId ? await prisma.campus.findUnique({ where: { id: e.campusId }, select: { name: true } }) : null
  const place = e.placeKind === 'OUTSIDE' ? e.address ?? '' : campus?.name ?? ''
  return {
    kind: e.kind, titleAr: e.titleAr, titleEn: e.titleEn, aboutAr: e.descriptionAr, aboutEn: e.descriptionEn, whenAr: dayLine(e, true), whenEn: dayLine(e, false),
    placeAr: e.placeKind === 'ONLINE' ? 'أونلاين' : place, placeEn: e.placeKind === 'ONLINE' ? 'Online' : place, ageFrom: e.ageFrom, ageTo: e.ageTo,
    seats: e.status === 'PUBLISHED' ? seatsLine(seatsLeft(e.maxSeats, await takenSeats(prisma, e.id)), s.seatsAt, e.waitingList) : null,
    early: earlyOn(m, cairoToday()) ? { pct: m.earlyPct!, until: m.earlyUntil! } : null,
  }
}

export async function kit(user: Who, id: string, mayEdit: boolean) {
  const e = await eventFor(user, id)
  if (e.inviteOnly) throw new EventsError('INVITE_ONLY', 'An invite-only event has no marketing · الفعالية بالدعوة بس، مالهاش تسويق', 409)
  if (mayEdit && e.status !== 'CANCELLED') await ensureLinks(e, user.id)
  const m = marketingOf(e.marketing)
  const links = await prisma.eventLink.findMany({ where: { eventId: id }, orderBy: { createdAt: 'asc' } })
  const opens = new Map((await prisma.shortLink.findMany({ where: { code: { in: links.map((l) => l.code) } }, select: { code: true, clicks: true } })).map((x) => [x.code, x.clicks]))
  const bookings = await prisma.eventBooking.findMany({ where: { eventId: id }, select: { channel: true, status: true, invoiceId: true, attendees: { where: { kind: 'CHILD' }, select: { id: true } } } })
  const paid = new Map((await prisma.feeInvoice.findMany({ where: { id: { in: bookings.map((b) => b.invoiceId).filter(Boolean) as string[] } }, select: { id: true, paidAmount: true, refundedAmount: true } })).map((i) => [i.id, num(i.paidAmount) - num(i.refundedAmount)]))
  const [facts, photos, reviews, tasks, invites, partners, settings, skillLevels] = await Promise.all([
    factsOf(e, m), photoChoices(e), words(e, false),
    prisma.workTask.findMany({ where: { sourceKey: { startsWith: postKey(id, '') } }, orderBy: { dueDate: 'asc' }, select: { id: true, sourceKey: true, dueDate: true, status: true, assigneeId: true, autoClosedAt: true } }),
    prisma.eventInvite.groupBy({ by: ['reason'], where: { eventId: id }, _count: { _all: true } }),
    mayEdit ? prisma.partner.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 300 }) : [],
    marketingSettings(),
    e.subjectId ? prisma.level.findMany({ where: { subjectId: e.subjectId, isActive: true }, orderBy: { order: 'asc' }, select: { id: true, name: true } }) : [],
  ])
  const names = await (await import('@/lib/contacts/contact-log')).staffNames([...new Set(tasks.map((t) => t.assigneeId))])
  const r = results(links.map((l) => ({ channel: l.channel, variant: l.variant as Variant, label: l.label, code: l.code, opens: opens.get(l.code) ?? 0, views: l.views, cost: num(l.cost) })),
    bookings.map((b) => ({ channel: b.channel, status: b.status, children: b.attendees.length, paid: b.invoiceId ? paid.get(b.invoiceId) ?? 0 : 0 })), e.pageViews)
  return {
    id: e.id, slug: e.slug, status: e.status, facts, marketing: m, settings: { friendPct: settings.friendPct, weeklyMax: settings.weeklyMax, rules: settings.rules }, suggested: suggestMoments(e.kind),
    results: user.role === 'TEACHER' ? null : r,
    links: links.map((l) => ({ id: l.id, channel: l.channel, variant: l.variant as Variant, label: l.label, code: l.code, cost: num(l.cost) })),
    posts: tasks.map((t) => ({ kind: t.sourceKey!.split(':')[2] as PostKind, due: t.dueDate, done: t.status === 'DONE', who: names.get(t.assigneeId) ?? '' })),
    photos, reviews, invites: Object.fromEntries(invites.map((i) => [i.reason, i._count._all])) as Record<string, number>, partners, levels: skillLevels, faq: faqOf(e, m), mayEdit,
  }
}

export async function saveMarketing(user: Who, id: string, input: unknown) {
  const e = await eventFor(user, id)
  if (user.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'Instructors do not edit events · المدرّب مابيعدّلش الفعالية', 403)
  if (e.status === 'CANCELLED') throw new EventsError('ENDED', 'This event was cancelled · الفعالية دي اتلغت', 409)
  // only what is sent changes
  const v = marketingSchema.partial().parse(input)
  const next = { ...marketingOf(e.marketing), ...v }
  if (next.earlyPct && !next.earlyUntil) throw new EventsError('EARLY', 'Write the last day of the early offer · اكتب آخر يوم في خصم الحجز المبكر')
  if (next.earlyPct && next.earlyUntil! > firstDay(e).date) throw new EventsError('EARLY', 'The early offer must end before the event · خصم الحجز المبكر لازم يخلص قبل الفعالية')
  if (v.photos) for (const p of v.photos) if (!(await photoOf(p))) throw new EventsError('CONSENT', 'A photo has no consent from the family · فيه صورة العيلة ماوافقتش عليها', 409)
  if (next.lesson && !(await prisma.level.findFirst({ where: { id: next.lesson.levelId, ...(e.subjectId ? { subjectId: e.subjectId } : {}) }, select: { id: true } }))) throw new EventsError('LESSON', 'Choose a level of the event\'s course · اختار مستوى من كورس الفعالية')
  await prisma.event.update({ where: { id }, data: { marketing: next as Prisma.InputJsonValue } })
  if (next.versionB?.on) await ensureLinks({ id, slug: e.slug, marketing: next }, user.id)
  if (v.faq) await helpAnswer(id)
  return next
}

// ── what the public page adds (S1274) ───────────────────────────────────────

export async function publicExtras(slug: string, src: string | null) {
  const e = (await prisma.event.findUnique({ where: { slug }, include: { days: true, prices: true, team: true } })) as Full
  const m = marketingOf(e.marketing)
  const b = readSrc(src)?.variant === 'B' && m.versionB?.on ? m.versionB : null
  const s = await marketingSettings()
  const by = await inviterOf(src)
  const offer = bestOffer(m, { today: cairoToday(), friendPct: by ? m.friendPct ?? s.friendPct : 0, winBackPct: 0, variant: b ? 'B' : 'A' })
  const shown: number[] = []
  for (const [i, p] of (m.photos ?? []).entries()) if (await photoOf(p)) shown.push(i)
  return {
    startsAt: startsAt(firstDay(e)).toISOString(),
    headline: { en: b?.headlineEn || m.headlineEn || null, ar: b?.headlineAr || m.headlineAr || null },
    offer: offer && { pct: offer.pct, why: offer.why, until: offer.why === 'EARLY' ? m.earlyUntil! : null },
    seats: e.status === 'PUBLISHED' ? seatsLine(seatsLeft(e.maxSeats, await takenSeats(prisma, e.id)), s.seatsAt, e.waitingList) : null,
    photos: shown, reviews: (await words(e, true)).map(({ name, rating, note }) => ({ name, rating, note })), faq: faqOf(e, m), inviter: by?.name ?? null,
  }
}
export async function publicPhoto(slug: string, n: number): Promise<Response> {
  const e = await prisma.event.findUnique({ where: { slug }, select: { marketing: true, status: true, inviteOnly: true } })
  if (!e || e.inviteOnly || e.status === 'DRAFT') return new Response(null, { status: 404 })
  return photoResponse(marketingOf(e.marketing).photos?.[n])
}

// ── the family's invitation card and the ambassador's kit (S1273, S1277) ────

/** What a family shares: the facts, our words and its own link (its referral code). Booked families and ambassadors only. */
export async function familyKit(guardianId: string, eventId: string) {
  const e = (await prisma.event.findUnique({ where: { id: eventId }, include: { days: true, prices: true, team: true } })) as Full | null
  if (!e || e.status !== 'PUBLISHED' || e.inviteOnly || e.audience !== 'ANYONE') throw new EventsError('NOT_FOUND', 'Event not found · الفعالية مش موجودة', 404)
  const [booked, ambassador] = await Promise.all([prisma.eventBooking.count({ where: { eventId, guardianId, status: { not: 'CANCELLED' } } }), isAmbassador(guardianId)])
  if (!booked && !ambassador) throw new EventsError('FORBIDDEN', 'Book first, then invite your friends · احجزوا الأول وبعدين اعزموا أصحابكم', 403)
  const { ensureReferralCode } = await import('@/lib/referrals/engine')
  const code = await ensureReferralCode(guardianId)
  if (!code) throw new EventsError('BUSY', 'Try again · حاول تاني', 503)
  const m = marketingOf(e.marketing)
  const pct = m.friendPct ?? (await marketingSettings()).friendPct
  return { code, path: `/e/${e.slug}?src=${encodeURIComponent(`REF:${code}`)}`, friendPct: e.prices.some((p) => num(p.amount) > 0) ? pct : 0, ambassador, facts: await factsOf(e, m), headline: { ar: m.headlineAr ?? null, en: m.headlineEn ?? null }, tags: m.tags ?? [], photo: !!m.photos?.length, slug: e.slug }
}
export async function isAmbassador(guardianId: string) {
  const { getReferralSettings } = await import('@/lib/referrals/engine')
  const [n, s] = await Promise.all([prisma.referral.count({ where: { referrerGuardianId: guardianId, status: 'REWARDED' } }), getReferralSettings()])
  return n >= s.ambassadorAt
}
export const channelName = (c: string, label?: string | null) => CHANNEL_NAME[c] ?? { en: label ?? c, ar: label ?? c, icon: c.startsWith('PARTNER:') ? '🤝' : '🔗' }
