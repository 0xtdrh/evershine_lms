/**
 * S1331 the guest passports — the team's side: the follow-up list (who is hot comes first), what the instructor writes and
 * uploads for each child, sending the links, «we called them», turning a guest into a student, what the event brought, and the
 * sweep that sends + reminds. The family's side: ./guest-passport.ts. Pure rules: ./guest-rules.ts.
 */
import type { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { generateAuthenticatedUploadSignature, getBaseUploadFolder } from '@/lib/cloudinary'
import { linkAllowed, PROJECT_HOSTS } from '@/lib/community/rules'
import { loadPlaces, type Who } from '@/lib/places/server'
import { PROFILE_UPLOAD_FORMATS, checkUpload, type UploadMedia } from '@/lib/profile/rules'
import { isQuietNow } from '@/lib/quiet/engine'
import { EventsError, eventFor } from './engine'
import { ageOn } from './rules'
import { DONE_PCT, eventGuestSchema, eventYield, heatOf, reminderDue, type Heat } from './guest-rules'
import { ambassadorStamp, crm, guestSettings, isRegistered, makePassports, passportLink, photosAllowed, siteOrigin } from './guest-passport'
import type { GuestTemplateKey } from './guest-messages'

type Row = NonNullable<Awaited<ReturnType<typeof prisma.guestPassport.findUnique>>>
const num = (x: unknown) => Number(x ?? 0)
const office = (user: Who) => { if (user.role === 'TEACHER') throw new EventsError('FORBIDDEN', 'This is for the office · دي للمكتب', 403) }

async function passportFor(user: Who, id: string) {
  const p = await prisma.guestPassport.findUnique({ where: { id } })
  if (!p) throw new EventsError('NOT_FOUND', 'Passport not found · الباسبور مش موجود', 404)
  await eventFor(user, p.eventId) // the person's own places / team only
  return p
}

// ── messages ────────────────────────────────────────────────────────────────

async function messageVars(p: Row, origin: string) {
  const [e, g] = await Promise.all([
    prisma.event.findUnique({ where: { id: p.eventId }, select: { titleAr: true } }),
    p.guardianId ? prisma.guardian.findUnique({ where: { id: p.guardianId }, select: { firstName: true, phoneNumber: true, userId: true } }) : null,
  ])
  const codeEn = p.rewardCode ? `Your code ${p.rewardCode}: ${p.rewardCodePct}% off until ${p.rewardEnds}. ` : ''
  const codeAr = p.rewardCode ? `كود الخصم ${p.rewardCode}: ${p.rewardCodePct}% لحد ${p.rewardEnds}. ` : ''
  return { to: { phone: g?.phoneNumber ?? null, userId: g?.userId ?? null }, vars: { parent: g?.firstName ?? '', child: p.childName, event: e?.titleAr ?? '', link: await passportLink(p, origin), codeEn, codeAr } }
}

/** Sends a template (WhatsApp by itself when it is set up, else it waits for a click) + the notification. Marks «sent» only when WhatsApp went. */
export async function sendTo(p: Row, key: GuestTemplateKey, byUserId?: string | null) {
  const { to, vars } = await messageVars(p, siteOrigin())
  if (!to.phone) return false
  const { ensureBuiltIns, sendTemplate } = await import('@/lib/messages/engine')
  await ensureBuiltIns()
  const out = await sendTemplate(key, to, vars, { relatedType: 'GUEST_PASSPORT', relatedId: p.id, byUserId: byUserId ?? null, origin: siteOrigin() })
  const went = out.some((x) => x.channel === 'WHATSAPP' && x.status === 'SENT')
  if (went && (key === 'GUEST_PASSPORT_READY' || key === 'GUEST_THANKS')) await prisma.guestPassport.update({ where: { id: p.id }, data: { sentAt: new Date() } })
  return went
}

const keyNow = (p: Row): GuestTemplateKey =>
  !p.sentAt ? (p.kind === 'GUEST' ? 'GUEST_PASSPORT_READY' : 'GUEST_THANKS') : p.giftDoneAt ? 'GUEST_GIFT_DONE' : p.gift === 'PART' && p.openedAt && !p.giftStartAt ? 'GUEST_REMIND' : p.kind === 'GUEST' ? 'GUEST_PASSPORT_READY' : 'GUEST_THANKS'

/** The WhatsApp button of one child: the right message for where he is now. Pressing it counts as sent. */
export async function whatsappFor(user: Who, id: string, origin: string) {
  office(user)
  const p = await passportFor(user, id)
  if (!p.readyAt) throw new EventsError('STATE', 'Close the event first, then the passport is ready · اقفل الفعالية الأول علشان الباسبور يجهز', 409)
  const { to, vars } = await messageVars(p, origin)
  const key = keyNow(p)
  const [{ fill, whatsappLink }, { GUEST_TEMPLATES }] = await Promise.all([import('@/lib/messages/render'), import('./guest-messages')])
  const own = await prisma.messageTemplate.findFirst({ where: { key, isActive: true }, select: { bodyAr: true, bodyEn: true } })
  const base = GUEST_TEMPLATES.find((t) => t.key === key)!
  const text = fill(own?.bodyAr || own?.bodyEn || base.bodyAr, vars)
  const link = to.phone ? whatsappLink(to.phone, text) : null
  if (!link) throw new EventsError('NO_PHONE', 'No mobile to send to · مفيش رقم موبايل نبعت عليه', 409)
  if (!p.sentAt) await prisma.guestPassport.update({ where: { id }, data: { sentAt: new Date() } })
  await crm(p, 'WHATSAPP', '🎫', user.id)
  return { link, page: vars.link }
}

/** The office hears at once when a guest finishes the gift or asks for something. */
export async function tellTeam(p: Pick<Row, 'id' | 'eventId' | 'childName' | 'campusId' | 'kind'>, what: 'GIFT_DONE' | 'TRIAL' | 'CALL') {
  try {
    const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
    const ids = await usersWithPermission('events', 'update', p.campusId)
    const people = await prisma.user.findMany({ where: { id: { in: ids }, role: { not: 'TEACHER' } }, select: { id: true } })
    const t = { GIFT_DONE: ['finished the gift — call the family today', 'خلّص الهدية — كلّموا العيلة النهارده'], TRIAL: ['wants a trial session', 'عايز حصة تجربة'], CALL: ['asks for a call about registering', 'طالب مكالمة عن التسجيل'] }[what]
    await notifyUsers(people.map((u) => u.id), 'EVENT_BOOKING', { title: `🔥 ${p.childName}`, titleAr: `🔥 ${p.childName}`, message: `${p.childName} ${t[0]}`, messageAr: `${p.childName} ${t[1]}`, relatedId: p.eventId })
  } catch (err) { console.warn('[GUEST_TEAM]', err) }
}

let lastSweep = 0
/** Sends the passports of closed events and one reminder (throttled; from the badge poll / today page and the daily job). */
export async function sweepGuests(now = new Date(), force = false) {
  // in the quiet hours they wait for the morning (S1353: one setting, lib/quiet)
  if (!force && (now.getTime() - lastSweep < 600_000 || (await isQuietNow(now)))) return { sent: 0, reminded: 0 }
  lastSweep = now.getTime()
  const s = await guestSettings()
  if (!s.on) return { sent: 0, reminded: 0 }
  let sent = 0, reminded = 0
  const due = await prisma.guestPassport.findMany({ where: { readyAt: { lte: new Date(now.getTime() - s.sendAfterHours * 3_600_000), gte: new Date(now.getTime() - 14 * 86_400_000) }, sentAt: null, triedAt: null }, take: 200 })
  for (const p of due) {
    // only the run that claims the row sends it
    if (!(await prisma.guestPassport.updateMany({ where: { id: p.id, triedAt: null }, data: { triedAt: now } })).count) continue
    try { if (await sendTo(p, p.kind === 'GUEST' ? 'GUEST_PASSPORT_READY' : 'GUEST_THANKS')) sent++ } catch (err) { console.warn('[GUEST_SEND]', p.id, err) }
  }
  const quiet = await prisma.guestPassport.findMany({ where: { kind: 'GUEST', gift: 'PART', remindedAt: null, followedAt: null, giftStartAt: null, openedAt: { lte: new Date(now.getTime() - s.remindDays * 86_400_000) }, expiresAt: { gt: now } }, take: 200 })
  for (const p of quiet) {
    if (!reminderDue({ ...p, registered: await isRegistered(p) }, s.remindDays, now)) continue
    if (!(await prisma.guestPassport.updateMany({ where: { id: p.id, remindedAt: null }, data: { remindedAt: now } })).count) continue
    try { await sendTo(p, 'GUEST_REMIND'); reminded++ } catch (err) { console.warn('[GUEST_REMIND]', p.id, err) }
  }
  return { sent, reminded }
}

// ── the list ────────────────────────────────────────────────────────────────

/** What each guest's family paid after the event (registration), without the event's own invoice. One query per need, not per child. */
async function facts(rows: Row[]) {
  const memberIds = rows.filter((r) => !r.studentId && !r.convertedId && r.memberId).map((r) => r.memberId!)
  const members = new Map((memberIds.length ? await prisma.familyMember.findMany({ where: { id: { in: memberIds } }, select: { id: true, studentId: true } }) : []).map((m) => [m.id, m.studentId]))
  const sidOf = (r: Row) => r.convertedId ?? r.studentId ?? (r.memberId ? members.get(r.memberId) ?? null : null)
  const sids = [...new Set(rows.map(sidOf).filter(Boolean) as string[])]
  const [enr, inv] = sids.length ? await Promise.all([
    prisma.studentEnrollment.findMany({ where: { studentId: { in: sids }, classSection: { kind: { not: 'RECORDED' } } }, select: { studentId: true }, distinct: ['studentId'] }),
    prisma.feeInvoice.findMany({ where: { studentId: { in: sids }, paidAmount: { gt: 0 } }, select: { id: true, studentId: true, createdAt: true, paidAmount: true, refundedAmount: true } }),
  ]) : [[], []]
  const eventInv = new Set((inv.length ? await prisma.eventBooking.findMany({ where: { invoiceId: { in: inv.map((i) => i.id) } }, select: { invoiceId: true } }) : []).map((b) => b.invoiceId))
  const learning = new Set(enr.map((e) => e.studentId))
  return new Map(rows.map((r) => {
    const sid = sidOf(r)
    const registered = !!sid && learning.has(sid)
    const money = registered ? inv.filter((i) => i.studentId === sid && !eventInv.has(i.id) && i.createdAt >= r.createdAt).reduce((s, i) => s + num(i.paidAmount) - num(i.refundedAmount), 0) : 0
    return [r.id, { studentId: sid, registered, money }]
  }))
}

const RANK: Record<Heat, number> = { HOT: 0, WARM: 1, COLD: 2, DONE: 3 }

/** One event's children, or every guest of the person's places (last 120 days). An instructor sees his event's children without mobiles or money. */
export async function guestList(user: Who, q: { eventId?: string | null } = {}) {
  let where: Prisma.GuestPassportWhereInput
  if (q.eventId) { await eventFor(user, q.eventId); where = { eventId: q.eventId } }
  else {
    office(user)
    const places = await loadPlaces(user)
    where = { kind: 'GUEST', readyAt: { gte: new Date(Date.now() - 120 * 86_400_000) }, ...(places.all ? {} : { OR: [{ campusId: null }, { campusId: { in: places.campusIds } }] }) }
  }
  const rows = await prisma.guestPassport.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500 })
  const desk = user.role !== 'TEACHER'
  const [f, events, atts, guardians] = await Promise.all([
    facts(rows),
    prisma.event.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.eventId))] } }, select: { id: true, titleEn: true, titleAr: true, photoRule: true } }),
    prisma.eventAttendee.findMany({ where: { id: { in: rows.map((r) => r.attendeeId) } }, select: { id: true, note: true, noteVideo: true, photos: true, projectUrl: true, booking: { select: { photoConsent: true, termsAt: true } } } }),
    desk ? prisma.guardian.findMany({ where: { id: { in: rows.map((r) => r.guardianId).filter(Boolean) as string[] } }, select: { id: true, firstName: true, lastName: true, phoneNumber: true } }) : [],
  ])
  const ev = new Map(events.map((e) => [e.id, e])), at = new Map(atts.map((a) => [a.id, a]))
  const gu = new Map<string, { firstName: string; lastName: string; phoneNumber: string }>(guardians.map((g) => [g.id, g] as const))
  const today = cairoToday()
  const list = rows.map((r) => {
    const x = f.get(r.id)!, a = at.get(r.attendeeId), e = ev.get(r.eventId), g = r.guardianId ? gu.get(r.guardianId) : null
    return {
      id: r.id, eventId: r.eventId, event: { en: e?.titleEn ?? '', ar: e?.titleAr ?? '' }, kind: r.kind as 'GUEST' | 'THANKS', name: r.childName, age: r.birthDate ? ageOn(r.birthDate, today) : null,
      heat: r.kind === 'GUEST' ? heatOf({ ...r, registered: x.registered }) : 'DONE' as Heat,
      ready: !!r.readyAt, sentAt: r.sentAt, openedAt: r.openedAt, views: r.views, gift: r.gift, giftWhy: r.giftWhy, giftPct: r.giftPct, giftStartAt: r.giftStartAt, giftDoneAt: r.giftDoneAt, trialAt: r.trialAt, callAt: r.callAt,
      friends: r.friends, followedAt: r.followedAt, followNote: desk ? r.followNote : null, code: desk ? r.rewardCode : null,
      registered: x.registered, converted: !!r.convertedAt, studentId: desk ? x.studentId : null, dob: desk ? r.birthDate : null, campusId: r.campusId, parent: g ? { name: `${g.firstName} ${g.lastName}`.trim(), phone: g.phoneNumber } : null,
      note: a?.note ?? '', hasVideo: !!a?.noteVideo, photos: ((a?.photos as unknown[] | null) ?? []).length, projectUrl: a?.projectUrl ?? '', photosAllowed: !!(a && e && photosAllowed(e, a.booking)),
    }
  })
  const last = (r: (typeof list)[number]) => Math.max(...[r.trialAt, r.callAt, r.giftDoneAt, r.openedAt].map((d) => d?.getTime() ?? 0))
  list.sort((a, b) => RANK[a.heat] - RANK[b.heat] || last(b) - last(a))
  return list
}

/** For the today page: guests to call, and links that wait for a click (no automatic WhatsApp). */
export async function guestCounts(campusIds: string[] | null) {
  const mine: Prisma.GuestPassportWhereInput = campusIds === null ? {} : { OR: [{ campusId: null }, { campusId: { in: campusIds } }] }
  const asked = await prisma.guestPassport.findMany({ where: { kind: 'GUEST', readyAt: { gte: new Date(Date.now() - 120 * 86_400_000) }, AND: [mine, { OR: [{ giftDoneAt: { not: null } }, { trialAt: { not: null } }, { callAt: { not: null } }] }] } })
  const f = await facts(asked)
  return {
    hot: asked.filter((r) => heatOf({ ...r, registered: f.get(r.id)!.registered }) === 'HOT'),
    toSend: await prisma.guestPassport.count({ where: { ...mine, sentAt: null, triedAt: { not: null }, readyAt: { gte: new Date(Date.now() - 14 * 86_400_000) } } }),
  }
}

// ── the instructor's words, video and photos ────────────────────────────────

const folderOf = (attendeeId: string) => `${getBaseUploadFolder()}/event-guests/${attendeeId}`
const limits = (m: UploadMedia) => ({ maxUploadMb: m.resourceType === 'video' ? 60 : 10, maxVideoSeconds: 30 }) as Parameters<typeof checkUpload>[2]

async function attendeeFor(user: Who, passportOrAttendee: { eventId: string; attendeeId: string }) {
  const e = await eventFor(user, passportOrAttendee.eventId)
  const a = await prisma.eventAttendee.findFirst({ where: { id: passportOrAttendee.attendeeId, eventId: e.id, kind: 'CHILD' }, include: { booking: { select: { photoConsent: true, termsAt: true, status: true } } } })
  if (!a) throw new EventsError('NOT_FOUND', 'Child not found in this event · الطفل مش موجود في الفعالية دي', 404)
  return { e, a }
}

export async function uploadSignatureFor(user: Who, eventId: string, attendeeId: string) {
  await attendeeFor(user, { eventId, attendeeId })
  return generateAuthenticatedUploadSignature(folderOf(attendeeId), PROFILE_UPLOAD_FORMATS)
}

const mediaSchema = z.object({ publicId: z.string().max(300), resourceType: z.enum(['image', 'video']), format: z.string().max(10), bytes: z.number().int().min(0), duration: z.number().nullish() })
const noteSchema = z.object({
  note: z.string().trim().max(300).optional(), projectUrl: z.string().trim().max(500).optional(),
  video: mediaSchema.nullish(), addPhoto: mediaSchema.optional(), removePhotos: z.boolean().optional(),
})
/** Saves what is sent, leaves the rest. A child's photo is refused without the family's consent (the instructor's own video is not a photo of the child). */
export async function saveGuestNote(user: Who, eventId: string, attendeeId: string, input: unknown) {
  const v = noteSchema.parse(input)
  const { e, a } = await attendeeFor(user, { eventId, attendeeId })
  if (v.projectUrl && !linkAllowed(v.projectUrl)) throw new EventsError('LINK', `Project links only from: ${PROJECT_HOSTS.slice(0, 5).join(', ')}… · لينك المشروع من المواقع دي بس`)
  const good = (m: UploadMedia) => { const c = checkUpload(m, folderOf(attendeeId), limits(m)); if (!c.ok) throw new EventsError('FILE', c.message ?? 'File refused · الملف مرفوض') }
  if (v.video) { if (v.video.resourceType !== 'video') throw new EventsError('FILE', 'Choose a video · اختار فيديو'); good(v.video as UploadMedia) }
  const photos = v.removePhotos ? [] : [...((a.photos as unknown[] | null) ?? [])]
  if (v.addPhoto) {
    if (!photosAllowed(e, a.booking)) throw new EventsError('CONSENT', 'The family did not agree to photos of this child · العيلة ماوافقتش على تصوير الطفل ده', 403)
    if (v.addPhoto.resourceType !== 'image') throw new EventsError('FILE', 'Choose a photo · اختار صورة')
    if (photos.length >= 6) throw new EventsError('MAX', 'Six photos at most · 6 صور بالكتير')
    good(v.addPhoto as UploadMedia); photos.push(v.addPhoto)
  }
  await prisma.eventAttendee.update({
    where: { id: attendeeId },
    data: {
      ...(v.note !== undefined ? { note: v.note || null } : {}), ...(v.projectUrl !== undefined ? { projectUrl: v.projectUrl || null } : {}),
      ...(v.video !== undefined ? { noteVideo: (v.video ?? null) as never } : {}), ...(v.addPhoto || v.removePhotos ? { photos: photos as Prisma.InputJsonValue } : {}),
      ...(v.note || v.video ? { noteById: user.id } : {}),
    },
  })
  return { photos: photos.length }
}

// ── following up, a new link, becoming a student ────────────────────────────

export async function followed(user: Who, id: string, note: unknown) {
  office(user)
  const p = await passportFor(user, id)
  const text = String(note ?? '').trim().slice(0, 300)
  await prisma.guestPassport.update({ where: { id }, data: { followedAt: new Date(), followedById: user.id, followNote: text || null } })
  await crm(p, 'CALL', text || '📞', user.id)
  return { ok: true }
}

/** A new link: the old one stops at once (sent to a wrong number, for example). */
export async function newLink(user: Who, id: string, origin?: string) {
  office(user)
  const p = await passportFor(user, id)
  const { createHash } = await import('node:crypto')
  await prisma.guestPassport.update({ where: { id }, data: { tokenVer: { increment: 1 }, tokenHash: createHash('sha256').update(randomUUID()).digest('hex'), sentAt: null } })
  const now = (await prisma.guestPassport.findUnique({ where: { id: p.id } }))!
  return { page: await passportLink(now, origin) }
}

/** The guest is a student now: after a person confirms it is the same child, the stamp, the certificate, the photos and «ambassador» move to the student's own passport. Once. */
export async function convertGuest(user: Who, id: string) {
  office(user)
  const p = await passportFor(user, id)
  const sid = (await facts([p])).get(id)!.studentId
  if (!sid) throw new EventsError('NO_STUDENT', 'This child is not a student yet: register the family first · الطفل ده لسه مش طالب: سجّل العيلة الأول', 409)
  const claimed = await prisma.guestPassport.updateMany({ where: { id, convertedAt: null }, data: { convertedAt: new Date(), convertedBy: user.id, convertedId: sid } })
  if (!claimed.count) throw new EventsError('DONE', 'Moved already · اتنقل قبل كده', 409)
  const [e, a] = await Promise.all([prisma.event.findUnique({ where: { id: p.eventId } }), prisma.eventAttendee.findUnique({ where: { id: p.attendeeId }, include: { booking: { select: { channel: true, photoConsent: true, termsAt: true } } } })])
  if (!e || !a) return { ok: true }
  await prisma.eventAttendee.update({ where: { id: a.id }, data: { studentId: sid } })
  const { ensurePassport } = await import('@/lib/passport/engine')
  await ensurePassport(sid)
  if (e.stamp) {
    const { eventStampId } = await import('./engine')
    try {
      await prisma.studentStamp.create({ data: { stampId: await eventStampId(), studentId: sid, refKey: `EVENT:${e.id}`, label: e.titleAr.slice(0, 160), source: 'EVENT', awardedById: user.id } })
      await prisma.eventAttendee.update({ where: { id: a.id }, data: { stampedAt: new Date() } })
    } catch { /* has it already */ }
  }
  if (e.certificate && !a.certificateId) {
    try {
      const { issueCertificate } = await import('@/lib/certificates/engine')
      const r = await issueCertificate({ studentId: sid, type: 'COMPLETION', title: `Participation — ${e.titleEn} · شهادة مشاركة — ${e.titleAr}`.slice(0, 190), issuedBy: user.id, scopeKey: `EVENT:${e.id}`, remarks: `EVENT:${e.id}`, auto: false, isRevealed: true })
      await prisma.eventAttendee.update({ where: { id: a.id }, data: { certificateId: r.id } })
    } catch (err) { console.warn('[GUEST_CERT]', err) }
  }
  if (photosAllowed(e, a.booking)) {
    for (const m of (a.photos as unknown[] | null) ?? []) {
      await prisma.projectUpload.create({ data: { studentId: sid, title: e.titleAr.slice(0, 160), media: m as Prisma.InputJsonValue, uploaderRole: user.role, uploadedById: user.id, status: 'APPROVED', decidedById: user.id, decidedAt: new Date() } }).catch((err) => console.warn('[GUEST_PHOTO]', err))
    }
  }
  if (p.friends > 0) await ambassadorStamp(sid, e.id)
  // he came by a friend's link: the friend's family is the one who brought him (its reward follows the referral settings)
  const m = /^GP:([A-Z2-9]{8})$/.exec(a.booking.channel ?? '')
  if (m) {
    try {
      const from = await prisma.guestPassport.findUnique({ where: { inviteCode: m[1] }, select: { guardianId: true } })
      const g = from?.guardianId && from.guardianId !== p.guardianId ? await prisma.guardian.findUnique({ where: { id: from.guardianId }, select: { phoneNumber: true } }) : null
      if (g) await (await import('@/lib/referrals/engine')).linkReferral({ studentId: sid, codeOrPhone: g.phoneNumber, userId: user.id })
    } catch (err) { console.warn('[GUEST_REFERRAL]', err) }
  }
  return { ok: true, studentId: sid }
}

// ── what the event brought ──────────────────────────────────────────────────

/** Cost: what the manager typed, else the template's costs, else the team's pay. */
async function costOf(eventId: string, came: number) {
  const e = await prisma.event.findUnique({ where: { id: eventId }, include: { team: true, days: true } })
  const typed = eventGuestSchema.safeParse(e?.guest ?? {})
  if (typed.success && typed.data.cost != null) return { cost: typed.data.cost, from: 'TYPED' as const }
  const t = e?.templateId ? await prisma.eventTemplate.findUnique({ where: { id: e.templateId }, select: { body: true } }) : null
  const c = (t?.body as { costs?: unknown } | null)?.costs as { perChild?: { amount?: number }[]; fixed?: { amount?: number }[] } | null
  if (c) {
    const sum = (l?: { amount?: number }[]) => (l ?? []).reduce((s, x) => s + num(x.amount), 0)
    const total = sum(c.perChild) * came + sum(c.fixed)
    if (total) return { cost: total, from: 'TEMPLATE' as const }
  }
  const { teamPay, totalHours } = await import('./rules')
  const { eventIncome } = await import('./engine')
  const income = await eventIncome(eventId)
  return { cost: (e?.team ?? []).reduce((s, m) => s + teamPay({ payMode: m.payMode as never, payAmount: num(m.payAmount) }, { hours: totalHours(e!.days), days: e!.days.length, income }), 0), from: 'TEAM' as const }
}

export async function guestReport(user: Who, eventId: string) {
  await eventFor(user, eventId)
  if (user.role === 'TEACHER') return null
  const rows = await prisma.guestPassport.findMany({ where: { eventId, kind: 'GUEST' } })
  const f = await facts(rows)
  const c = await costOf(eventId, await prisma.eventAttendee.count({ where: { eventId, kind: 'CHILD', checkins: { some: {} } } }))
  const y = eventYield(rows.map((r) => ({ opened: !!r.openedAt, started: !!r.giftStartAt, done: !!r.giftDoneAt || r.giftPct >= DONE_PCT, registered: f.get(r.id)!.registered, money: f.get(r.id)!.money })), c.cost)
  return { ...y, costFrom: c.from, friends: rows.reduce((s, r) => s + r.friends, 0) }
}

export async function setCost(user: Who, eventId: string, cost: unknown) {
  office(user)
  const e = await eventFor(user, eventId)
  const v = z.object({ cost: z.number().min(0).max(10_000_000).nullable() }).parse({ cost })
  const { cost: _old, ...rest } = eventGuestSchema.catch({}).parse(e.guest ?? {})
  await prisma.event.update({ where: { id: eventId }, data: { guest: { ...rest, ...(v.cost != null ? { cost: v.cost } : {}) } } })
  return guestReport(user, eventId)
}

/** Owner board: guests of the last 90 days and how many of them learn here now. */
export async function guestConversion(campusIds: string[] | null) {
  const rows = await prisma.guestPassport.findMany({ where: { kind: 'GUEST', readyAt: { gte: new Date(Date.now() - 90 * 86_400_000) }, ...(campusIds ? { campusId: { in: campusIds } } : {}) } })
  const f = await facts(rows)
  return { guests: rows.length, registered: rows.filter((r) => f.get(r.id)!.registered).length, money: rows.reduce((s, r) => s + f.get(r.id)!.money, 0) }
}

/** The printed cards: makes the passports of the children who came so far; before closing, the link says «after the event». */
export async function guestCards(user: Who, eventId: string, origin: string) {
  const e = await eventFor(user, eventId)
  await makePassports(eventId)
  const rows = await prisma.guestPassport.findMany({ where: { eventId, kind: 'GUEST' }, orderBy: { childName: 'asc' } })
  return { event: { en: e.titleEn, ar: e.titleAr, date: e.days.map((d) => d.date).sort()[0] }, cards: await Promise.all(rows.map(async (p) => ({ id: p.id, name: p.childName, link: await passportLink(p, origin) }))) }
}
