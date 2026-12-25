/**
 * Partners B2-b — the day-to-day between us and a partner body (pure rules = ./ops-rules.ts):
 *  - requests from the portal: «this session cannot be held» (S509) and the body's own days off (S522) — we approve;
 *  - problems: our instructor tells the place (S796), a body that teaches our curriculum tells us;
 *  - the instructor's arrival by the QR in the hall (S795) and the body's «the session happened» (S497);
 *  - money a body takes from families while the deal says the body collects: it notes it, we confirm → a normal payment + receipt.
 */
import type { Prisma } from '@prisma/client'
import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'
import { placeOrAllWhere, placeWhere, viewerGroups } from './server'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionDay, shortDay } from '@/lib/dates/session-day'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { notifyHoliday, notifySessionCancelled } from '@/lib/notifications/session-events'
import { slotsOnDate } from './day-slots'
import { recordPayment } from '@/lib/fees/record-payment'
import type { PortalCtx } from './server'
import { childName, teaches } from './rules'
import { ABSENCE_LABELS, allowedAbsence, isAbsenceOption } from '@/lib/partners/body-teacher'
import { dealFor, programmeDeals } from '@/lib/partners/deal-engine'
import { arrivalFlag, cancelVerdict, cleanOps, collectProblem, daysIn, daysOffProblem, issueProblem, sessionForScan, topicsFor, type CollectInput, type OpsSettings } from './ops-rules'

type Fail = { ok: false; code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'FORBIDDEN'; message: string }
export type Outcome<T = unknown> = { ok: true; value: T } | Fail
const bad = (message: string, code: Fail['code'] = 'INVALID'): Fail => ({ ok: false, code, message })
const KEY = 'partners.ops'
const dayDate = (v: string) => new Date(`${v}T00:00:00.000Z`)
const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const cairoTime = (at = new Date()) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(at).replace('24:', '00:')

export async function opsSettings(): Promise<OpsSettings> { return cleanOps(await getSetting<unknown>(KEY, null)) }
export async function saveOpsSettings(userId: string, raw: unknown): Promise<OpsSettings> {
  const next = cleanOps(raw)
  await setSetting(KEY, next, userId)
  return next
}

const canAct = (ctx: PortalCtx) => !ctx.preview && ctx.role !== 'VIEWER'
async function partnerPlaces(partnerId: string) {
  return prisma.campus.findMany({ where: { partnerId }, select: { id: true, name: true } })
}
async function partnerGroup(ctx: Pick<PortalCtx, 'partnerId' | 'places'>, groupId: string) {
  return prisma.classSection.findFirst({ where: { id: groupId, campus: { partnerId: ctx.partnerId }, ...placeWhere(ctx) }, select: { id: true, campusId: true, className: true, sectionName: true, scheduleSlots: true, status: true, programmeId: true } })
}
const groupName = (g: { className: string; sectionName: string | null }) => `${g.className} ${g.sectionName ?? ''}`.trim()

async function tellStaff(partnerId: string, title: string, titleAr: string, message = '', messageAr = '') {
  try {
    const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, accountManagerId: true } })
    await notifyUsers([...(await usersWithPermission('partners', 'update')), p?.accountManagerId], 'PARTNER_REQUEST', { title, titleAr, message: message || (p?.name ?? ''), messageAr: messageAr || (p?.name ?? ''), relatedId: partnerId })
  } catch (err) { console.error('[partner-ops] notify failed', err) }
}
async function tellPartner(partnerId: string, title: string, titleAr: string, message: string, messageAr: string) {
  try {
    const ids = (await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', isActive: true, partnerRole: { in: ['MANAGER', 'COORDINATOR'] } }, select: { id: true } })).map((u) => u.id)
    await notifyUsers(ids, 'PARTNER_REQUEST', { title, titleAr, message, messageAr, relatedId: partnerId })
  } catch (err) { console.error('[partner-ops] notify failed', err) }
}

// ── cancelling one session ───────────────────────────────────────────────────
/** The session is off: the calendar, the families and the partner's statement («cancelled by the partner») all follow. */
async function applyCancel(userId: string, groupId: string, day: string, reason: string) {
  const date = dayDate(day)
  await prisma.cancelledSession.upsert({ where: { classSectionId_date: { classSectionId: groupId, date } }, create: { classSectionId: groupId, date, reason: reason.slice(0, 180), cancelledBy: userId }, update: {} })
  const log = await prisma.groupSessionLog.findUnique({ where: { classSectionId_sessionDate: { classSectionId: groupId, sessionDate: date } }, select: { id: true } })
  if (!log) await prisma.groupSessionLog.create({ data: { classSectionId: groupId, sessionDate: date, status: 'CANCELLED_PARTNER', note: reason.slice(0, 500), createdById: userId } }).catch(() => undefined)
  await notifySessionCancelled(groupId, day, null)
}

export async function askCancel(ctx: PortalCtx, groupId: unknown, day: unknown, text: unknown): Promise<Outcome<{ id: string; state: string; urgent: boolean }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  const g = typeof groupId === 'string' ? await partnerGroup(ctx, groupId) : null
  if (!g || g.status !== 'ACTIVE') return bad('Group not found · الجروب مش موجود', 'NOT_FOUND')
  const reason = String(text ?? '').trim().slice(0, 1000)
  const today = cairoToday()
  const d = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) ? day : null
  const settings = await opsSettings()
  let sessionTime: string | null = null, alreadyOff = false, recorded = false, openSame = false, approvedThisMonth = 0
  if (d) {
    const date = dayDate(d)
    const [slots, off, log, marked, same, month] = await Promise.all([
      slotsOnDate([{ id: g.id, campusId: g.campusId, scheduleSlots: g.scheduleSlots }], d),
      prisma.cancelledSession.count({ where: { classSectionId: g.id, date } }),
      prisma.groupSessionLog.findUnique({ where: { classSectionId_sessionDate: { classSectionId: g.id, sessionDate: date } }, select: { status: true } }),
      prisma.enrollmentAttendanceRecord.count({ where: { attendanceDate: date, studentEnrollment: { classSectionId: g.id } } }),
      prisma.partnerRequest.count({ where: { partnerId: ctx.partnerId, kind: 'CANCEL', groupId: g.id, day: d, status: 'OPEN' } }),
      prisma.partnerRequest.count({ where: { partnerId: ctx.partnerId, kind: 'CANCEL', status: 'APPROVED', day: { startsWith: d.slice(0, 7) } } }),
    ])
    sessionTime = slots.get(g.id)?.[0]?.time ?? null
    alreadyOff = off > 0 || (!!log && log.status !== 'HELD')
    recorded = marked > 0 || log?.status === 'HELD'
    openSame = same > 0
    approvedThisMonth = month
  }
  const v = cancelVerdict({ rule: ctx.switches.cancelRule ?? 'ASK', today, nowTime: cairoTime(), day: d, sessionTime, alreadyOff, recorded, openSame, approvedThisMonth, text: reason }, settings)
  if ('message' in v) return bad(v.message, 'CONFLICT')
  const row = await prisma.partnerRequest.create({
    data: { partnerId: ctx.partnerId, campusId: g.campusId, kind: 'CANCEL', side: 'PARTNER', byUserId: ctx.userId, groupId: g.id, day: d!, urgent: v.urgent, overLimit: v.overLimit, text: reason, status: v.direct ? 'APPROVED' : 'OPEN', ...(v.direct && { decidedAt: new Date(), answer: 'By the agreement · حسب الاتفاق' }) },
    select: { id: true, status: true },
  })
  if (v.direct) await applyCancel(ctx.userId, g.id, d!, reason)
  await tellStaff(ctx.partnerId,
    v.direct ? `Session cancelled by the partner: ${groupName(g)} — ${sessionDay(d!, false)}` : `${v.urgent ? 'URGENT — ' : ''}The partner asks to cancel a session: ${groupName(g)} — ${sessionDay(d!, false)}`,
    v.direct ? `الشريك لغى حصة: ${groupName(g)} — ${sessionDay(d!, true)}` : `${v.urgent ? 'عاجل — ' : ''}الشريك طالب إلغاء حصة: ${groupName(g)} — ${sessionDay(d!, true)}`,
    reason.slice(0, 180), reason.slice(0, 180))
  return { ok: true, value: { id: row.id, state: row.status, urgent: v.urgent } }
}

export async function askDaysOff(ctx: PortalCtx, from: unknown, to: unknown, name: unknown): Promise<Outcome<{ id: string }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  if (!teaches(ctx.coops)) return bad('Not part of your portal · مش في بوابتك', 'FORBIDDEN')
  const label = String(name ?? '').trim().slice(0, 120)
  const problem = daysOffProblem(cairoToday(), from, to, label)
  if (problem) return bad(problem)
  if ((await prisma.partnerRequest.count({ where: { partnerId: ctx.partnerId, kind: 'DAYS_OFF', status: 'OPEN' } })) >= 10) return bad('Wait until we answer your earlier requests · استنى لما نرد على طلباتك اللي فاتت', 'CONFLICT')
  const row = await prisma.partnerRequest.create({ data: { partnerId: ctx.partnerId, kind: 'DAYS_OFF', side: 'PARTNER', byUserId: ctx.userId, day: from as string, dayTo: to as string, text: label }, select: { id: true } })
  await tellStaff(ctx.partnerId, `The partner sent its days off: ${label}`, `الشريك بعت أيام إجازته: ${label}`, `${shortDay(String(from), false)} → ${shortDay(String(to), false)}`, `من ${shortDay(String(from), true)} لحد ${shortDay(String(to), true)}`)
  return { ok: true, value: row }
}

// ── schools part و: «our teacher is away» ─────────────────────────────────────
/** The options the running deal of this group allows (its programme's deal, else the place deal; none = every option). */
async function absenceOptionsFor(partnerId: string, g: { campusId: string; programmeId?: string | null }) {
  const now = new Date()
  const prog = g.programmeId ? (await programmeDeals(partnerId, now, now)).find((d) => d.programmeId === g.programmeId) : null
  const deal = prog ?? (await dealFor(partnerId, g.campusId, now, now))
  return allowedAbsence((deal as { absenceOptions?: unknown } | null)?.absenceOptions)
}

/** The body's own instructor is away on a session day: the body picks what should happen (from what its deal allows). */
export async function askTeacherOff(ctx: PortalCtx, groupId: unknown, day: unknown, option: unknown, text: unknown): Promise<Outcome<{ id: string }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  if (!ctx.coops.includes('LICENCE')) return bad('Not part of your portal · مش في بوابتك', 'FORBIDDEN')
  const g = typeof groupId === 'string' ? await partnerGroup(ctx, groupId) : null
  if (!g || g.status !== 'ACTIVE') return bad('Group not found · الجروب مش موجود', 'NOT_FOUND')
  const d = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) ? day : null
  if (!d) return bad('Choose the day · اختار اليوم')
  if (d < cairoToday()) return bad('That day has passed · اليوم ده عدّى', 'CONFLICT')
  if (!isAbsenceOption(option)) return bad('Choose what should happen · اختار يحصل إيه')
  const allowed = await absenceOptionsFor(ctx.partnerId, g)
  if (!allowed.includes(option)) return bad('Your agreement does not allow this choice · اتفاقكم مش بيسمح بالاختيار ده', 'CONFLICT')
  if (await prisma.partnerRequest.count({ where: { partnerId: ctx.partnerId, kind: 'TEACH_OFF', groupId: g.id, day: d, status: 'OPEN' } })) return bad('Already sent for this day · اتبعت لليوم ده قبل كده', 'CONFLICT')
  const note = String(text ?? '').trim().slice(0, 1000)
  const row = await prisma.partnerRequest.create({ data: { partnerId: ctx.partnerId, campusId: g.campusId, kind: 'TEACH_OFF', side: 'PARTNER', byUserId: ctx.userId, groupId: g.id, day: d, topic: option, text: note || ABSENCE_LABELS[option].ar }, select: { id: true } })
  await tellStaff(ctx.partnerId, `The partner's own teacher is away: ${groupName(g)} — ${sessionDay(d, false)} (${ABSENCE_LABELS[option].en})`, `مدرّسة الجهة غايبة: ${groupName(g)} — ${sessionDay(d, true)} (${ABSENCE_LABELS[option].ar})`, note.slice(0, 180), note.slice(0, 180))
  return { ok: true, value: row }
}

/** A body that teaches OUR curriculum tells us about a problem (curriculum, kits). */
export async function partnerIssue(ctx: PortalCtx, topic: unknown, text: unknown, groupId: unknown): Promise<Outcome<{ id: string }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  if (!ctx.coops.includes('LICENCE')) return bad('Not part of your portal · مش في بوابتك', 'FORBIDDEN')
  const t = String(text ?? '').trim().slice(0, 1000)
  const problem = issueProblem('PARTNER', topic, t)
  if (problem) return bad(problem)
  const g = typeof groupId === 'string' && groupId ? await partnerGroup(ctx, groupId) : null
  if (typeof groupId === 'string' && groupId && !g) return bad('Group not found · الجروب مش موجود', 'NOT_FOUND')
  if ((await prisma.partnerRequest.count({ where: { partnerId: ctx.partnerId, kind: 'ISSUE', side: 'PARTNER', status: 'OPEN' } })) >= 20) return bad('Too many open problems — talk to TechNova · مشاكل مفتوحة كتير — كلّم TechNova', 'CONFLICT')
  const row = await prisma.partnerRequest.create({ data: { partnerId: ctx.partnerId, campusId: g?.campusId ?? null, kind: 'ISSUE', side: 'PARTNER', byUserId: ctx.userId, groupId: g?.id ?? null, day: cairoToday(), topic: topic as string, text: t }, select: { id: true } })
  await tellStaff(ctx.partnerId, 'A partner reported a problem', 'شريك بلّغ عن مشكلة', t.slice(0, 180), t.slice(0, 180))
  return { ok: true, value: row }
}

/** The place marks a problem our instructor reported as solved. */
export async function solveIssue(ctx: PortalCtx, id: unknown, note: unknown): Promise<Outcome> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  if (typeof id !== 'string') return bad('Not found · مش موجود', 'NOT_FOUND')
  const claimed = await prisma.partnerRequest.updateMany({ where: { id, partnerId: ctx.partnerId, ...placeOrAllWhere(ctx), kind: 'ISSUE', side: 'STAFF', status: 'OPEN' }, data: { status: 'DONE', answer: String(note ?? '').trim().slice(0, 500) || null, decidedById: ctx.userId, decidedAt: new Date() } })
  if (!claimed.count) return bad('Not found · مش موجود', 'NOT_FOUND')
  await tellStaff(ctx.partnerId, 'The place says a problem is solved', 'المكان بيقول المشكلة اتحلّت')
  return { ok: true, value: null }
}

/** S497: the body says «yes, today's session happened» — or that something is not right. One answer per session. */
export async function markSession(ctx: PortalCtx, groupId: unknown, ok: unknown, note: unknown): Promise<Outcome> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  const g = typeof groupId === 'string' ? await partnerGroup(ctx, groupId) : null
  if (!g) return bad('Group not found · الجروب مش موجود', 'NOT_FOUND')
  const today = cairoToday(), date = dayDate(today)
  const held = (await prisma.enrollmentAttendanceRecord.count({ where: { attendanceDate: date, studentEnrollment: { classSectionId: g.id } } })) > 0
    || (await prisma.groupSessionLog.count({ where: { classSectionId: g.id, sessionDate: date, status: 'HELD' } })) > 0
  if (!held) return bad('No session was recorded for this group today · مفيش حصة اتسجّلت للجروب ده النهارده', 'CONFLICT')
  const fine = ok === true
  const why = String(note ?? '').trim().slice(0, 500)
  if (!fine && why.length < 5) return bad('Write what is not right · اكتب إيه اللي مش مظبوط')
  try {
    await prisma.partnerSessionMark.create({ data: { partnerId: ctx.partnerId, groupId: g.id, day: today, byUserId: ctx.userId, ok: fine, note: fine ? null : why } })
  } catch { return bad('Already answered for this session · اترد على الحصة دي قبل كده', 'CONFLICT') }
  if (!fine) await tellStaff(ctx.partnerId, `The partner disputes today's session: ${groupName(g)}`, `الشريك معترض على حصة النهارده: ${groupName(g)}`, why.slice(0, 180), why.slice(0, 180))
  return { ok: true, value: null }
}

const REQ = { id: true, kind: true, side: true, groupId: true, day: true, dayTo: true, urgent: true, overLimit: true, topic: true, text: true, status: true, answer: true, createdAt: true, campusId: true } as const

/** The portal's «requests» screen: what the body asked, what our instructor reported about the place, and what it may ask. */
export async function portalOps(ctx: PortalCtx) {
  const only = await viewerGroups(ctx) // schools part ج
  const [rows, groups, places, settings, collect] = await Promise.all([
    prisma.partnerRequest.findMany({ where: { partnerId: ctx.partnerId, ...placeOrAllWhere(ctx) }, orderBy: { createdAt: 'desc' }, take: 60, select: REQ }),
    prisma.classSection.findMany({ where: { campus: { partnerId: ctx.partnerId }, ...placeWhere(ctx), status: 'ACTIVE', kind: { not: 'RECORDED' }, ...(only && { id: { in: only } }) }, select: { id: true, className: true, sectionName: true }, orderBy: { className: 'asc' }, take: 200 }),
    partnerPlaces(ctx.partnerId),
    opsSettings(),
    collectorNow(ctx.partnerId),
  ])
  const gName = new Map(groups.map((g) => [g.id, groupName(g)]))
  const pName = new Map(places.map((p) => [p.id, p.name]))
  const month = cairoToday().slice(0, 7)
  const rule = ctx.switches.cancelRule ?? 'ASK'
  return {
    requests: rows.map((r) => ({ id: r.id, kind: r.kind, mine: r.side === 'PARTNER', group: r.groupId ? gName.get(r.groupId) ?? null : null, place: r.campusId ? pName.get(r.campusId) ?? null : null, day: r.day, dayTo: r.dayTo, urgent: r.urgent, topic: r.topic, text: r.text, state: r.status, answer: r.answer, at: r.createdAt })),
    groups: groups.map((g) => ({ id: g.id, name: groupName(g) })),
    can: { act: canAct(ctx), cancel: teaches(ctx.coops) && rule !== 'CLOSED', daysOff: teaches(ctx.coops), issue: ctx.coops.includes('LICENCE'), collect },
    cancelRule: rule, cancelPerMonth: settings.cancelPerMonth, noticeHours: settings.noticeHours,
    cancelledThisMonth: rows.filter((r) => r.kind === 'CANCEL' && r.status === 'APPROVED' && r.day?.startsWith(month)).length,
    issueTopics: topicsFor('PARTNER'),
    // schools part و: what the body may pick when its own teacher is away (per group: its deal)
    absence: ctx.coops.includes('LICENCE') ? await absenceByGroup(ctx.partnerId, groups.map((g) => g.id)) : null,
  }
}

async function absenceByGroup(partnerId: string, ids: string[]) {
  const gs = await prisma.classSection.findMany({ where: { id: { in: ids } }, select: { id: true, campusId: true, programmeId: true } })
  const out: Record<string, string[]> = {}
  for (const g of gs) out[g.id] = await absenceOptionsFor(partnerId, g)
  return { byGroup: out, labels: ABSENCE_LABELS }
}

// ── staff side ───────────────────────────────────────────────────────────────
export async function decideRequest(userId: string, partnerId: string, id: string, approve: boolean, answer: unknown): Promise<Outcome<{ status: string }>> {
  const r = await prisma.partnerRequest.findFirst({ where: { id, partnerId }, select: REQ })
  if (!r) return bad('Request not found · الطلب مش موجود', 'NOT_FOUND')
  const text = String(answer ?? '').trim().slice(0, 1000)
  if (r.kind === 'ISSUE') {
    // a problem: we close it with what was done (the place can also close the ones our instructor reported)
    if (text.length < 3) return bad('Write what was done · اكتب اتعمل إيه')
    const done = await prisma.partnerRequest.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'DONE', answer: text, decidedById: userId, decidedAt: new Date() } })
    if (!done.count) return bad('Already closed · اتقفلت قبل كده', 'CONFLICT')
    if (r.side === 'PARTNER') await tellPartner(partnerId, 'We answered the problem you reported', 'ردّينا على المشكلة اللي بلّغت عنها', text.slice(0, 180), text.slice(0, 180))
    return { ok: true, value: { status: 'DONE' } }
  }
  if (!approve && text.length < 3) return bad('Write why it is refused (the partner reads it) · اكتب سبب الرفض (الشريك هيقراه)')
  if (approve && (r.kind === 'CANCEL' || r.kind === 'TEACH_OFF') && r.day && r.day < cairoToday()) return bad('That day has passed · اليوم ده عدّى', 'CONFLICT')
  const claimed = await prisma.partnerRequest.updateMany({ where: { id, status: 'OPEN' }, data: { status: approve ? 'APPROVED' : 'REFUSED', answer: text || null, decidedById: userId, decidedAt: new Date() } })
  if (!claimed.count) return bad('Already decided · اتقرر فيه قبل كده', 'CONFLICT')
  if (approve && r.kind === 'CANCEL' && r.groupId && r.day) await applyCancel(userId, r.groupId, r.day, r.text)
  // schools part و: «our teacher is away» + «cancel» = the session is off and taken off the account (counted as cancelled by the partner)
  if (approve && r.kind === 'TEACH_OFF' && r.topic === 'CANCEL' && r.groupId && r.day) await applyCancel(userId, r.groupId, r.day, r.text)
  if (approve && r.kind === 'DAYS_OFF' && r.day && r.dayTo) {
    const days = daysIn(r.day, r.dayTo)
    for (const place of await partnerPlaces(partnerId)) {
      const have = new Set((await prisma.holiday.findMany({ where: { campusId: place.id, date: { in: days.map(dayDate) } }, select: { date: true } })).map((h) => dayOf(h.date)))
      const fresh = days.filter((d) => !have.has(d))
      if (!fresh.length) continue
      await prisma.holiday.createMany({ data: fresh.map((d) => ({ date: dayDate(d), campusId: place.id, name: r.text.slice(0, 120), createdById: userId })) })
      await notifyHoliday(place.id, fresh, r.text.slice(0, 120))
    }
  }
  const what = r.kind === 'CANCEL' ? { en: 'your request about a session', ar: 'طلبك عن الحصة' } : r.kind === 'TEACH_OFF' ? { en: 'what happens while your teacher is away', ar: 'اللي هيحصل في غياب مدرّستكم' } : { en: 'your days off', ar: 'أيام إجازتك' }
  const whenText = (ar: boolean) => (!r.day ? '' : r.kind === 'CANCEL' || r.kind === 'TEACH_OFF' || !r.dayTo ? sessionDay(r.day, ar) : ar ? `من ${shortDay(r.day, true)} لحد ${shortDay(r.dayTo, true)}` : `${shortDay(r.day, false)} → ${shortDay(r.dayTo, false)}`)
  await tellPartner(partnerId, approve ? `We approved ${what.en}` : `We could not approve ${what.en}`, approve ? `وافقنا على ${what.ar}` : `ماقدرناش نوافق على ${what.ar}`, text.slice(0, 180) || whenText(false), text.slice(0, 180) || whenText(true))
  return { ok: true, value: { status: approve ? 'APPROVED' : 'REFUSED' } }
}

/** Our instructor (or staff) reports a problem at a partner's place. */
export async function staffIssue(userId: string, campusId: string, topic: unknown, text: unknown, groupId?: string | null): Promise<Outcome<{ id: string }>> {
  const place = await prisma.campus.findUnique({ where: { id: campusId }, select: { id: true, name: true, partnerId: true } })
  if (!place?.partnerId) return bad('This is not a partner place · ده مش مكان شريك', 'NOT_FOUND')
  const t = String(text ?? '').trim().slice(0, 1000)
  const problem = issueProblem('STAFF', topic, t)
  if (problem) return bad(problem)
  if ((await prisma.partnerRequest.count({ where: { campusId, kind: 'ISSUE', side: 'STAFF', byUserId: userId, day: cairoToday() } })) >= 10) return bad('Too many reports today · بلاغات كتير النهارده', 'CONFLICT')
  const row = await prisma.partnerRequest.create({ data: { partnerId: place.partnerId, campusId, kind: 'ISSUE', side: 'STAFF', byUserId: userId, groupId: groupId ?? null, day: cairoToday(), topic: topic as string, text: t }, select: { id: true } })
  await tellPartner(place.partnerId, `A problem in ${place.name}`, `مشكلة في ${place.name}`, t.slice(0, 180), t.slice(0, 180))
  await tellStaff(place.partnerId, `Place problem reported: ${place.name}`, `اتبلّغ عن مشكلة في المكان: ${place.name}`, t.slice(0, 180), t.slice(0, 180))
  return { ok: true, value: row }
}

// ── arrival by the QR in the hall (S795) ─────────────────────────────────────
export async function arrivalCode(campusId: string, renew = false): Promise<string | null> {
  const place = await prisma.campus.findUnique({ where: { id: campusId }, select: { partnerId: true } })
  if (!place?.partnerId) return null
  const have = await prisma.placeArrivalCode.findUnique({ where: { campusId } })
  if (have && !renew) return have.code
  const code = randomBytes(12).toString('hex')
  await prisma.placeArrivalCode.upsert({ where: { campusId }, create: { campusId, code }, update: { code } })
  return code
}

/** The instructor scanned the QR in the hall: proof of place and time for the session nearest to now. */
export async function scanArrival(userId: string, code: unknown): Promise<Outcome<{ place: string; group: string | null; time: string | null; at: string; again: boolean; campusId: string }>> {
  const teacher = await prisma.teacher.findUnique({ where: { userId }, select: { id: true, isActive: true } })
  if (!teacher?.isActive) return bad('Arrival is for instructors · تسجيل الوصول للمدربين', 'FORBIDDEN')
  const c = typeof code === 'string' && /^[a-f0-9]{24}$/.test(code) ? await prisma.placeArrivalCode.findUnique({ where: { code } }) : null
  if (!c) return bad('This code is not known — ask the office for the new one · الكود ده مش معروف — اطلب الجديد من المكتب', 'NOT_FOUND')
  const place = await prisma.campus.findUnique({ where: { id: c.campusId }, select: { name: true } })
  const today = cairoToday(), now = cairoTime()
  const groups = await prisma.classSection.findMany({ where: { campusId: c.campusId, status: 'ACTIVE', subjectOfferings: { some: { teacherId: teacher.id } } }, select: { id: true, campusId: true, className: true, sectionName: true, scheduleSlots: true } })
  const slots = await slotsOnDate(groups.map((g) => ({ id: g.id, campusId: g.campusId, scheduleSlots: g.scheduleSlots })), today)
  const sessions = groups.flatMap((g) => (slots.get(g.id) ?? []).map((s) => ({ groupId: g.id, name: groupName(g), time: s.time })))
  const hit = sessionForScan(sessions, now, await opsSettings())
  const had = await prisma.placeArrival.findFirst({ where: { campusId: c.campusId, userId, day: today, groupId: hit?.groupId ?? null }, select: { time: true } })
  if (had) return { ok: true, value: { place: place?.name ?? '', group: hit?.name ?? null, time: hit?.time ?? null, at: had.time, again: true, campusId: c.campusId } }
  await prisma.placeArrival.create({ data: { campusId: c.campusId, userId, teacherId: teacher.id, day: today, at: new Date(), time: now, groupId: hit?.groupId ?? null } })
  return { ok: true, value: { place: place?.name ?? '', group: hit?.name ?? null, time: hit?.time ?? null, at: now, again: false, campusId: c.campusId } }
}

/** For the portal's «today»: when our instructor arrived, per group. */
export async function arrivalsToday(partnerId: string): Promise<Map<string, string>> {
  const places = (await partnerPlaces(partnerId)).map((p) => p.id)
  const rows = places.length ? await prisma.placeArrival.findMany({ where: { campusId: { in: places }, day: cairoToday(), groupId: { not: null } }, select: { groupId: true, time: true }, orderBy: { at: 'asc' } }) : []
  const out = new Map<string, string>()
  for (const r of rows) if (r.groupId && !out.has(r.groupId)) out.set(r.groupId, r.time)
  return out
}
export async function marksToday(partnerId: string): Promise<Map<string, boolean>> {
  const rows = await prisma.partnerSessionMark.findMany({ where: { partnerId, day: cairoToday() }, select: { groupId: true, ok: true } })
  return new Map(rows.map((r) => [r.groupId, r.ok]))
}

/** Staff: requests, disputes, the QR of each place, and the last 30 days of held sessions with their arrival flag. */
export async function staffOps(partnerId: string) {
  const places = await partnerPlaces(partnerId)
  const ids = places.map((p) => p.id)
  const since = new Date(Date.now() - 30 * 86_400_000)
  const sinceDay = dayOf(since)
  const none = !ids.length
  const [rows, groups, marks, arrivals, attended, settings, codes] = await Promise.all([
    prisma.partnerRequest.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 80 }),
    prisma.classSection.findMany({ where: { campusId: { in: ids } }, select: { id: true, campusId: true, className: true, sectionName: true, scheduleSlots: true } }),
    prisma.partnerSessionMark.findMany({ where: { partnerId, day: { gte: sinceDay } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    prisma.placeArrival.findMany({ where: { campusId: { in: ids }, day: { gte: sinceDay } }, orderBy: { at: 'asc' } }),
    prisma.enrollmentAttendanceRecord.groupBy({ by: ['attendanceDate', 'studentEnrollmentId'], where: { attendanceDate: { gte: since }, studentEnrollment: { classSection: { campusId: { in: ids } } } }, take: 5000, orderBy: { attendanceDate: 'desc' } }),
    opsSettings(),
    prisma.placeArrivalCode.findMany({ where: { campusId: { in: ids } } }),
  ])
  const enrolOf = new Map((!attended.length ? [] : await prisma.studentEnrollment.findMany({ where: { id: { in: [...new Set(attended.map((a) => a.studentEnrollmentId))] } }, select: { id: true, classSectionId: true } })).map((e) => [e.id, e.classSectionId]))
  const heldLogs = await prisma.groupSessionLog.findMany({ where: { sessionDate: { gte: since }, status: 'HELD', taughtByTeacherId: { not: null }, classSectionId: { in: groups.map((g) => g.id) } }, select: { classSectionId: true, sessionDate: true } })
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set([...rows.map((r) => r.byUserId), ...arrivals.map((a) => a.userId)])] } }, select: { id: true, displayName: true, email: true } })
  const teachers = await prisma.teacher.findMany({ where: { userId: { in: users.map((u) => u.id) } }, select: { userId: true, firstName: true, lastName: true } })
  const who = (id: string) => { const u = users.find((x) => x.id === id), t = teachers.find((x) => x.userId === id); return u?.displayName || (t ? `${t.firstName} ${t.lastName ?? ''}`.trim() : '') || u?.email?.split('@')[0] || '' }
  const gOf = new Map(groups.map((g) => [g.id, g]))
  const held = new Set<string>()
  for (const a of attended) { const g = enrolOf.get(a.studentEnrollmentId); if (g) held.add(`${g}|${dayOf(a.attendanceDate)}`) }
  for (const l of heldLogs) held.add(`${l.classSectionId}|${dayOf(l.sessionDate)}`)
  const sessions = [...held].map((k) => {
    const [groupId, day] = k.split('|')
    const g = gOf.get(groupId)
    const wd = new Date(`${day}T12:00:00Z`).getUTCDay()
    const slot = (Array.isArray(g?.scheduleSlots) ? (g!.scheduleSlots as { dayOfWeek: number; time: string }[]) : []).find((s) => s.dayOfWeek === wd)?.time ?? null
    const scan = arrivals.find((a) => a.day === day && a.groupId === groupId) ?? arrivals.find((a) => a.day === day && a.campusId === g?.campusId)
    const mark = marks.find((m) => m.groupId === groupId && m.day === day)
    return { groupId, group: g ? groupName(g) : '', day, time: slot, scan: scan?.time ?? null, by: scan ? who(scan.userId) : null, flag: slot ? arrivalFlag(slot, scan?.time ?? null) : scan ? ('ON_TIME' as const) : ('NO_SCAN' as const), partnerSays: mark ? (mark.ok ? 'OK' : 'DISPUTE') : null, note: mark?.note ?? null }
  }).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 120)
  return {
    requests: rows.map((r) => ({ id: r.id, kind: r.kind, side: r.side, group: r.groupId && gOf.get(r.groupId) ? groupName(gOf.get(r.groupId)!) : null, place: places.find((p) => p.id === r.campusId)?.name ?? null, day: r.day, dayTo: r.dayTo, urgent: r.urgent, overLimit: r.overLimit, topic: r.topic, text: r.text, status: r.status, answer: r.answer, by: who(r.byUserId), at: r.createdAt })),
    sessions, noScan: sessions.filter((s) => s.flag === 'NO_SCAN').length, disputes: sessions.filter((s) => s.partnerSays === 'DISPUTE').length,
    places: places.map((p) => ({ id: p.id, name: p.name, code: codes.find((c) => c.campusId === p.id)?.code ?? null })),
    settings, issueTopics: topicsFor('STAFF'),
  }
}

// ── money the body collects from families ────────────────────────────────────
/** Is the body the collector today? (a deal that says the PARTNER collects is running) */
export async function collectorNow(partnerId: string): Promise<boolean> {
  const today = dayDate(cairoToday())
  return (await prisma.partnerDeal.count({ where: { partnerId, isActive: true, collector: 'PARTNER', validFrom: { lte: today }, OR: [{ validTo: null }, { validTo: { gte: today } }] } })) > 0
}
const OPEN_INVOICE = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] as const

/**
 * schools part هـ (17/12): which invoices the body may note a payment on — all its groups' invoices while a deal says the body
 * collects (as before), else only those of programmes whose families pay the body (payTo SCHOOL / BOTH). null = none.
 */
/** schools part هـ: does the body note family payments (screen «collect» shown)? */
export async function bodyCollects(partnerId: string): Promise<boolean> {
  return !!(await collectScope(partnerId))
}
async function collectScope(partnerId: string): Promise<Prisma.FeeInvoiceWhereInput | null> {
  if (await collectorNow(partnerId)) return { classSection: { campus: { partnerId } } }
  const some = await prisma.classSection.count({ where: { campus: { partnerId }, payTo: { in: ['SCHOOL', 'BOTH'] } } })
  return some ? { classSection: { campus: { partnerId }, payTo: { in: ['SCHOOL', 'BOTH'] } } } : null
}

/** … and only of the classes this person may see (security night 25/12: a person of one branch, or a class teacher, saw the unpaid invoices of every branch). */
async function myCollectScope(ctx: PortalCtx): Promise<Prisma.FeeInvoiceWhereInput | null> {
  const scope = await collectScope(ctx.partnerId)
  const only = scope && (await viewerGroups(ctx))
  return only ? { AND: [scope, { classSectionId: { in: only } }] } : scope
}

/** Unpaid invoices of the children in the body's groups — shown ONLY while the body is the collector (owner 11/12). */
export async function portalCollect(ctx: PortalCtx) {
  const scope = await myCollectScope(ctx)
  if (!scope) return null
  const invoices = await prisma.feeInvoice.findMany({
    where: { status: { in: [...OPEN_INVOICE] }, ...scope },
    select: { id: true, challanNumber: true, totalAmount: true, paidAmount: true, dueDate: true, student: { select: { firstName: true, lastName: true } }, classSection: { select: { className: true, sectionName: true, installmentsAllowed: true } } },
    orderBy: { dueDate: 'asc' }, take: 300,
  })
  const only = await viewerGroups(ctx)
  const mineNotes = only ? { invoiceId: { in: (await prisma.feeInvoice.findMany({ where: { classSectionId: { in: only } }, select: { id: true } })).map((i) => i.id) } } : {}
  const notes = await prisma.partnerCollection.findMany({ where: { partnerId: ctx.partnerId, ...mineNotes }, orderBy: { createdAt: 'desc' }, take: 60, select: { id: true, invoiceId: true, amount: true, method: true, paidOn: true, status: true, note: true, receiptNumber: true, childName: true } })
  const pending = new Map<string, number>()
  for (const n of notes) if (n.status === 'PENDING') pending.set(n.invoiceId, (pending.get(n.invoiceId) ?? 0) + Number(n.amount))
  return {
    invoices: invoices.map((i) => ({ id: i.id, number: i.challanNumber, child: childName(i.student.firstName, i.student.lastName), group: i.classSection ? groupName(i.classSection) : '', whole: !!i.classSection && !i.classSection.installmentsAllowed, due: Math.round((Number(i.totalAmount) - Number(i.paidAmount)) * 100) / 100, waiting: pending.get(i.id) ?? 0, dueDate: i.dueDate ? dayOf(i.dueDate) : null })),
    notes: notes.map((n) => ({ id: n.id, child: n.childName, amount: Number(n.amount), method: n.method, paidOn: n.paidOn, status: n.status, note: n.note, receipt: n.receiptNumber })),
    canAct: canAct(ctx),
  }
}

export async function noteCollection(ctx: PortalCtx, invoiceId: unknown, p: CollectInput): Promise<Outcome<{ id: string }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  const scope = await myCollectScope(ctx)
  if (!scope) return bad('Not part of your portal · مش في بوابتك', 'FORBIDDEN')
  const inv = typeof invoiceId === 'string' ? await prisma.feeInvoice.findFirst({ where: { id: invoiceId, status: { in: [...OPEN_INVOICE] }, ...scope }, select: { id: true, studentId: true, totalAmount: true, paidAmount: true, student: { select: { firstName: true, lastName: true } }, classSection: { select: { installmentsAllowed: true } } } }) : null
  if (!inv) return bad('Invoice not found · الفاتورة مش موجودة', 'NOT_FOUND')
  const waiting = await prisma.partnerCollection.findMany({ where: { invoiceId: inv.id, status: 'PENDING' }, select: { amount: true } })
  const problem = collectProblem(Number(inv.totalAmount) - Number(inv.paidAmount), waiting.reduce((s, x) => s + Number(x.amount), 0), p, cairoToday())
  if (problem) return bad(problem)
  // a group that takes no instalments: the family pays the whole rest at once — say so now, not when we confirm
  const rest = Math.round((Number(inv.totalAmount) - Number(inv.paidAmount)) * 100) / 100
  if (inv.classSection && !inv.classSection.installmentsAllowed && Number(p.amount) < rest - 0.009) return bad(`This group is paid in one go (${rest}) · الجروب ده بيتدفع مرة واحدة (${rest})`)
  // the invoice row is held while we look again: a double press never notes the same money twice (14/12)
  const row = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM FeeInvoice WHERE id = ${inv.id} FOR UPDATE`
    const again = await tx.partnerCollection.findMany({ where: { invoiceId: inv.id, status: 'PENDING' }, select: { amount: true } })
    if (again.length > waiting.length) return null
    return tx.partnerCollection.create({
      data: { partnerId: ctx.partnerId, invoiceId: inv.id, studentId: inv.studentId, childName: childName(inv.student.firstName, inv.student.lastName), amount: Math.round(Number(p.amount) * 100) / 100, method: String(p.method).trim().slice(0, 50), paidOn: String(p.paidOn), byUserId: ctx.userId },
      select: { id: true },
    })
  })
  if (!row) return bad('Already noted — we will confirm it · اتسجّلت بالفعل وهنأكدها', 'CONFLICT')
  try { await notifyUsers(await usersWithPermission('fees', 'update'), 'PARTNER_MONEY', { title: 'A partner collected a family payment — confirm it', titleAr: 'شريك حصّل دفعة من عيلة — أكّدها', message: `${Number(p.amount)} EGP`, messageAr: `${Number(p.amount)} ج.م`, relatedId: ctx.partnerId }) } catch { /* never breaks the note */ }
  return { ok: true, value: row }
}

export async function staffCollections(partnerId: string) {
  const rows = await prisma.partnerCollection.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 100 })
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.byUserId))] } }, select: { id: true, displayName: true } })
  const numbers = await prisma.feeInvoice.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.invoiceId))] } }, select: { id: true, challanNumber: true } })
  return rows.map((r) => ({ id: r.id, invoiceId: r.invoiceId, invoice: numbers.find((n) => n.id === r.invoiceId)?.challanNumber ?? '', child: r.childName, amount: Number(r.amount), method: r.method, paidOn: r.paidOn, status: r.status, note: r.note, receipt: r.receiptNumber, paymentId: r.paymentId, by: users.find((u) => u.id === r.byUserId)?.displayName ?? '', at: r.createdAt }))
}

/** Confirm = a normal payment on the family's invoice (receipt, wallet, every rule); refuse = with a reason the body reads. */
export async function decideCollection(userId: string, partnerId: string, id: string, accept: boolean, note: unknown, method?: unknown): Promise<Outcome<{ status: string; receipt?: string }>> {
  const c = await prisma.partnerCollection.findFirst({ where: { id, partnerId } })
  if (!c) return bad('Not found · مش موجود', 'NOT_FOUND')
  const why = String(note ?? '').trim().slice(0, 300) || null
  if (!accept && !why) return bad('Write why it is refused (the partner reads it) · اكتب سبب الرفض (الشريك هيقراه)')
  const claimed = await prisma.partnerCollection.updateMany({ where: { id, status: 'PENDING' }, data: { status: accept ? 'CONFIRMED' : 'REFUSED', decidedById: userId, decidedAt: new Date(), note: why } })
  if (!claimed.count) return bad('Already decided · اتقرر فيه قبل كده', 'CONFLICT')
  if (!accept) {
    await tellPartner(partnerId, 'A payment you noted was not confirmed', 'دفعة سجّلتها ماتأكدتش', why ?? '', why ?? '')
    return { ok: true, value: { status: 'REFUSED' } }
  }
  const r = await recordPayment({ invoiceId: c.invoiceId, amount: Number(c.amount), method: typeof method === 'string' && method.trim() ? method.trim() : c.method, source: 'STAFF', receivedBy: userId, remarks: `Collected by the partner on ${c.paidOn} · حصّلها الشريك يوم ${c.paidOn}` })
  if ('code' in r) {
    await prisma.partnerCollection.update({ where: { id }, data: { status: 'PENDING', decidedById: null, decidedAt: null } })
    return bad(r.message, 'CONFLICT')
  }
  await prisma.partnerCollection.update({ where: { id }, data: { paymentId: r.payment.id, receiptNumber: r.receiptNumber } })
  // S820: the money is still with the partner → its own account, not the branch cash box
  try { await (await import('@/lib/partners/held')).placeCollected(r.payment.id, partnerId) } catch (err) { console.error('[partner-held] place failed', err) }
  return { ok: true, value: { status: 'CONFIRMED', receipt: r.receiptNumber } }
}

/** Today's work. */
export async function opsCounts() {
  const [requests, issues, collections] = await Promise.all([
    prisma.partnerRequest.count({ where: { status: 'OPEN', kind: { in: ['CANCEL', 'DAYS_OFF', 'TEACH_OFF'] } } }),
    prisma.partnerRequest.count({ where: { status: 'OPEN', kind: 'ISSUE', side: 'PARTNER' } }),
    prisma.partnerCollection.count({ where: { status: 'PENDING' } }),
  ])
  return { requests, issues, collections }
}
