/**
 * Item 6 batch 6-4 (owner 1/12): the CRM engine.
 *  - One file per mobile (`touchContact`): made or updated by forms, website requests, admissions, staff.
 *  - The journey + 🔥 are worked out from the file's events AND the family's real data (bookings, paid invoices, active
 *    groups, gift-course progress) — nobody moves a family by hand (lib/crm/journey.ts).
 *  - Assignment by the manager's rules (place / kind → people, in turn); the first contact is due 2 WORKING hours later,
 *    late ones go to the manager (`escalateLate`, from the daily job and «your work today»).
 *  - Activities (call / WhatsApp / note with an outcome), «not now» with a day, «not interested» with a reason, tasks.
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyUsers } from '@/lib/notifications/events'
import { loadPlaces, staffOfPlaceOptions } from '@/lib/places/server'
import { canonPhone } from '@/lib/forms/rules'
import { queueKey } from '@/lib/waiting/queues-rules'
import { DEFAULT_BODY_STAGES, cleanStages, type BodyStage } from './bodies'
import { logContact, staffNames } from '@/lib/contacts/contact-log'
import { DEFAULT_HOURS, addWorkingHours, interest, nextStep, stageOf, workOrder, type EventKind, type JourneyEvent, type WorkHours } from './journey'

type User = { id: string; role: string }
/** S1322: a customer file is put only in a branch this person works in; «no branch» (seen by everyone) needs all places. */
export async function mayPlaceAt(user: { id: string; role: string }, campusId: string | null | undefined) {
  const p = await loadPlaces(user)
  if (p.all) return
  if (!campusId || !p.campusIds.includes(campusId)) throw new CrmError('INVALID', 'Choose one of your branches · اختار فرع من فروعك')
}

export class CrmError extends Error {
  constructor(public code: 'NOT_FOUND' | 'INVALID', message: string) { super(message) }
}

export const KINDS = ['FAMILY', 'STUDENT', 'SCHOOL', 'COMPANY', 'PARTNER', 'SPONSOR', 'CUSTOMER'] as const
export type Kind = (typeof KINDS)[number]
export const LOST_REASONS = ['PRICE', 'TIME', 'PLACE', 'AGE', 'OTHER_PLACE', 'NO_ANSWER', 'NOT_NOW', 'OTHER'] as const
export const OUTCOMES = ['ANSWERED', 'NO_ANSWER', 'CALL_BACK', 'INTERESTED', 'NOT_INTERESTED'] as const

// ── settings ────────────────────────────────────────────────────────────────

export type CrmRule = { campusId: string | null; kind: Kind | null; userIds: string[] }
export type CrmSettings = { firstContactHours: number; workHours: WorkHours; rules: CrmRule[]; bodyStages: BodyStage[] }
const KEY = 'crm.settings'
export const DEFAULT_CRM: CrmSettings = { firstContactHours: 2, workHours: DEFAULT_HOURS, rules: [], bodyStages: DEFAULT_BODY_STAGES }
export async function crmSettings(): Promise<CrmSettings> {
  const raw = await getSetting<Partial<CrmSettings>>(KEY, DEFAULT_CRM)
  return { ...DEFAULT_CRM, ...raw, workHours: { ...DEFAULT_HOURS, ...(raw.workHours ?? {}) }, bodyStages: cleanStages(raw.bodyStages) }
}
export async function saveCrmSettings(userId: string, patch: Partial<CrmSettings>) {
  const cur = await crmSettings()
  const next: CrmSettings = {
    firstContactHours: Math.max(0.5, Math.min(72, Number(patch.firstContactHours ?? cur.firstContactHours))),
    workHours: patch.workHours ? { days: patch.workHours.days.filter((d) => d >= 0 && d <= 6), from: Math.max(0, Math.min(23, patch.workHours.from)), to: Math.max(1, Math.min(24, patch.workHours.to)) } : cur.workHours,
    bodyStages: patch.bodyStages ? cleanStages(patch.bodyStages) : cur.bodyStages,
    rules: (patch.rules ?? cur.rules).slice(0, 50).map((r) => ({ campusId: r.campusId || null, kind: (KINDS as readonly string[]).includes(r.kind ?? '') ? r.kind : null, userIds: (r.userIds ?? []).slice(0, 20) })),
  }
  await setSetting(KEY, next, userId)
  return next
}

// ── who owns a new file ─────────────────────────────────────────────────────

/** The people for a new file: the most specific rule (place + kind > place > kind > any), else the place's secretaries. */
async function poolFor(campusId: string | null, kind: Kind, s: CrmSettings): Promise<string[]> {
  const score = (r: CrmRule) => (r.campusId && r.campusId !== campusId) || (r.kind && r.kind !== kind) ? -1 : (r.campusId ? 2 : 0) + (r.kind ? 1 : 0)
  const best = [...s.rules].map((r) => ({ r, sc: score(r) })).filter((x) => x.sc >= 0 && x.r.userIds.length).sort((a, b) => b.sc - a.sc)[0]
  if (best) {
    // S1325: stopped people leave the rule's list; nobody left → the place's secretaries as if there were no rule
    const live = await (await import('@/lib/users/active')).activeUserIds(best.r.userIds)
    if (live.length) return live
  }
  const staff = await prisma.user.findMany({ where: { isActive: true, role: { in: ['SECRETARY'] as never[] }, ...(campusId ? { OR: staffOfPlaceOptions([campusId]) } : {}) } as never, select: { id: true } }) // 12/12: was admin: (secretaries never matched)
  return staff.map((u) => u.id)
}

async function pickOwner(campusId: string | null, kind: Kind, s: CrmSettings): Promise<string | null> {
  const pool = await (await import('@/lib/leaves/engine')).atWork(await poolFor(campusId, kind, s)) // S2675
  if (!pool.length) return null
  const load = await prisma.crmContact.groupBy({ by: ['ownerId'], where: { ownerId: { in: pool }, status: 'OPEN' }, _count: { _all: true } })
  return [...pool].sort((a, b) => (load.find((l) => l.ownerId === a)?._count._all ?? 0) - (load.find((l) => l.ownerId === b)?._count._all ?? 0))[0]
}

// ── make / update a file ────────────────────────────────────────────────────

export type TouchInput = {
  kind?: Kind; name?: string | null; orgName?: string | null; phone?: string | null; email?: string | null
  guardianId?: string | null; campusId?: string | null; source?: string | null; campaign?: string | null
  children?: { firstName?: string; dob?: string }[]; event?: { kind: EventKind | 'NOTE'; refType?: string; refId?: string; note?: string }
  byUserId?: string | null
  /** S2775: the team chose the ad by hand (a customer who wrote on WhatsApp) */
  adLinkId?: string | null
}

/** Make the file of this mobile (or update it): the same mobile is always the same file. Returns its id. */
export async function touchContact(v: TouchInput): Promise<string | null> {
  const phone = v.phone ? canonPhone(v.phone) : null
  if (!phone && !v.guardianId) return null
  const s = await crmSettings()
  // S2775: the ad that brought him (from the link he pressed); a person of the team typing a customer is not a visitor of an ad
  const ad = v.byUserId ? null : await (await import('@/lib/ads/engine')).adOf(v.source)
  const adLinkId = v.adLinkId ?? ad?.id ?? null
  if (ad) v = { ...v, source: ad.source, campaign: v.campaign ?? ad.name }
  let c = phone ? await prisma.crmContact.findUnique({ where: { phone } }) : await prisma.crmContact.findFirst({ where: { guardianId: v.guardianId } })
  // a family that is already a customer (a guardian with this mobile) is linked
  const guardianId = v.guardianId ?? (phone ? (await prisma.guardian.findFirst({ where: { phoneNumber: phone }, select: { id: true } }))?.id ?? null : null)
  if (!c) {
    const kind = v.kind ?? 'FAMILY'
    const now = new Date()
    c = await prisma.crmContact.create({
      data: {
        kind, name: (v.name || v.orgName || phone || 'Unknown').slice(0, 160), orgName: v.orgName ?? null, phone, email: v.email ?? null,
        guardianId, campusId: v.campusId ?? null, ownerId: await pickOwner(v.campusId ?? null, kind, s),
        firstSource: v.source ?? null, lastSource: v.source ?? null, campaign: v.campaign?.slice(0, 60) ?? null, adLinkId,
        firstDueAt: addWorkingHours(now, s.firstContactHours, s.workHours), children: v.children?.length ? v.children : undefined, createdById: v.byUserId ?? null,
      },
    })
    if (c.ownerId) {
      await notifyUsers([c.ownerId], 'CRM_LEAD', { title: `New contact: ${c.name}`, message: 'Contact them within the deadline', titleAr: `عميل جديد: ${c.name}`, messageAr: 'تواصل معاه في المعاد', relatedId: c.id })
    }
  } else {
    c = await prisma.crmContact.update({
      where: { id: c.id },
      data: {
        ...(v.name && (!c.name || c.name === c.phone) ? { name: v.name.slice(0, 160) } : {}), ...(v.email && !c.email ? { email: v.email } : {}), ...(guardianId && !c.guardianId ? { guardianId } : {}),
        ...(v.campusId && !c.campusId ? { campusId: v.campusId } : {}), ...(v.source ? { lastSource: v.source } : {}), ...(v.campaign ? { campaign: v.campaign.slice(0, 60) } : {}),
        // an ad gets the credit only for somebody who was not a customer yet
        ...(adLinkId && !c.adLinkId && ['KNOWN', 'TRIED', 'CHOSEN'].includes(c.stage) ? { adLinkId } : {}),
        // a «not now» / lost family that comes back is open again
        ...(c.status === 'LOST' || c.status === 'NOT_NOW' ? { status: 'OPEN', notNowUntil: null } : {}),
      },
    })
  }
  if (v.event) await prisma.crmEvent.create({ data: { contactId: c.id, kind: v.event.kind, refType: v.event.refType ?? null, refId: v.event.refId ?? null, note: v.event.note ?? null, byUserId: v.byUserId ?? null } })
  await refresh(c.id)
  return c.id
}

// ── the journey from the real data ──────────────────────────────────────────

/** The events of a file: its own timeline + what the family really did (bookings, payments, groups, gift course). */
async function eventsOf(c: { id: string; guardianId: string | null }): Promise<JourneyEvent[]> {
  const own = await prisma.crmEvent.findMany({ where: { contactId: c.id }, select: { kind: true, at: true } })
  const out: JourneyEvent[] = own.filter((e) => e.kind.length && !['NOTE', 'NOT_NOW', 'LOST', 'ASSIGNED', 'REOPENED'].includes(e.kind)).map((e) => ({ kind: e.kind as EventKind, at: e.at }))
  if (!c.guardianId) return out
  const g = await prisma.guardian.findUnique({ where: { id: c.guardianId }, select: { students: { select: { id: true } } } })
  const studentIds = g?.students.map((s) => s.id) ?? []
  const [bookings, waits, paid, enr, months] = await Promise.all([
    prisma.courseBooking.findMany({ where: { guardianId: c.guardianId }, select: { status: true, levelId: true, createdAt: true } }),
    studentIds.length ? prisma.waitingListEntry.findMany({ where: { studentId: { in: studentIds }, status: 'WAITING' }, select: { createdAt: true } }) : [],
    studentIds.length ? prisma.feeInvoice.findMany({ where: { studentId: { in: studentIds }, status: 'PAID' }, select: { updatedAt: true }, orderBy: { updatedAt: 'asc' }, take: 3 }) : [],
    studentIds.length ? prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, status: 'ACTIVE' }, select: { createdAt: true } }) : [],
    studentIds.length ? prisma.feeInvoice.count({ where: { studentId: { in: studentIds }, status: 'PAID' } }) : 0,
  ])
  for (const b of bookings) {
    if (b.levelId) out.push({ kind: 'LEVEL_SET', at: b.createdAt })
    if (['HOLD', 'CONFIRMED', 'REVIEW', 'PLACEMENT'].includes(b.status)) out.push({ kind: 'BOOKED', at: b.createdAt })
  }
  // a booking that waits has its place in the queue: one of the two is enough
  for (const w of waits.length ? waits : bookings.filter((b) => b.status === 'WAITING')) out.push({ kind: 'QUEUED', at: w.createdAt })
  if (paid[0]) out.push({ kind: 'PAID', at: paid[0].updatedAt })
  if (enr[0]) out.push({ kind: 'FIRST_SESSION', at: enr[0].createdAt })
  if (months >= 2 && paid[1]) out.push({ kind: 'MONTH_DONE', at: paid[1].updatedAt })
  if (months >= 3 && paid[2]) out.push({ kind: 'RENEWED', at: paid[2].updatedAt })
  return out
}

/** Recompute the cached stage + 🔥 of a file (and mark it WON when the family joined). */
export async function refresh(id: string) {
  const c = await prisma.crmContact.findUnique({ where: { id }, select: { id: true, guardianId: true, status: true } })
  if (!c) return
  const ev = await eventsOf(c)
  const stage = stageOf(ev)
  const { score } = interest(ev, new Date())
  const won = ['JOINED', 'FIRST_MONTH', 'CONTINUED'].includes(stage)
  await prisma.crmContact.update({ where: { id }, data: { stage, score, ...(won && c.status === 'OPEN' ? { status: 'WON' } : {}) } })
}

// ── staff: lists, one file, actions ─────────────────────────────────────────

export async function whereFor(user: User) {
  const p = await loadPlaces(user)
  return p.all ? {} : { OR: [{ campusId: null }, { campusId: { in: p.campusIds } }, { ownerId: user.id }] }
}

const heatOf = (score: number) => (score >= 60 ? 'HOT' : score >= 30 ? 'WARM' : 'COLD') as 'HOT' | 'WARM' | 'COLD'

const ORG_KINDS = ['SCHOOL', 'COMPANY', 'PARTNER', 'SPONSOR', 'CUSTOMER']

function stepFor(c: { kind?: string; stage: string; score: number; createdAt: Date; firstContactAt: Date | null; lastContactAt: Date | null; notNowUntil: Date | null; status: string }, now: Date, s: CrmSettings, extra: { giftDone?: boolean; testDone?: boolean; holdUntil?: Date | null } = {}) {
  // schools / companies / partners: no gift course or groups — first call, then keep in touch (their stages come in 6-5)
  if (c.kind && ORG_KINDS.includes(c.kind) && c.firstContactAt && c.status === 'OPEN') {
    const quiet = !c.lastContactAt || now.getTime() - c.lastContactAt.getTime() > 7 * 86_400_000
    return quiet ? { key: 'FOLLOW_UP' as const, en: 'No contact for a week — follow up', ar: 'أسبوع من غير تواصل — تابع معاهم', urgent: false, dueAt: null } : { key: 'NONE' as const, en: 'In touch', ar: 'على تواصل', urgent: false, dueAt: null }
  }
  return nextStep({ stage: c.stage as never, heat: heatOf(c.score), createdAt: c.createdAt, firstContactAt: c.firstContactAt, lastContactAt: c.lastContactAt, notNowUntil: c.status === 'NOT_NOW' ? c.notNowUntil : null, lost: c.status === 'LOST', giftDone: !!extra.giftDone, testDone: !!extra.testDone, holdUntil: extra.holdUntil ?? null }, now, s.workHours, s.firstContactHours)
}

export async function listContacts(user: User, q: { q?: string; kind?: string; status?: string; heat?: string; owner?: string; source?: string; stage?: string; late?: boolean; take?: number; skip?: number }) {
  const s = await crmSettings()
  const now = new Date()
  const lateWhere = { firstContactAt: null, firstDueAt: { lt: now }, status: 'OPEN' }
  const filters = [
    await whereFor(user),
    q.kind ? { kind: q.kind } : {},
    q.status ? { status: q.status } : { status: { in: ['OPEN', 'NOT_NOW'] } },
    q.owner === 'me' ? { ownerId: user.id } : q.owner === 'none' ? { ownerId: null } : q.owner ? { ownerId: q.owner } : {},
    q.source ? { OR: [{ firstSource: q.source }, { lastSource: q.source }] } : {},
    q.stage ? { stage: q.stage } : {},
    q.heat === 'HOT' ? { score: { gte: 60 } } : q.heat === 'WARM' ? { score: { gte: 30, lt: 60 } } : q.heat === 'COLD' ? { score: { lt: 30 } } : {},
    q.q ? { OR: [{ name: { contains: q.q } }, { phone: { contains: q.q } }, { orgName: { contains: q.q } }, { email: { contains: q.q } }] } : {},
  ]
  const where = { AND: [...filters, q.late ? lateWhere : {}] }
  const [rows, total, lateCount] = await Promise.all([
    prisma.crmContact.findMany({ where, orderBy: [{ score: 'desc' }, { createdAt: 'asc' }], take: Math.min(200, Math.max(1, Math.floor(q.take ?? 60) || 60)), skip: Math.max(0, Math.floor(q.skip ?? 0) || 0) }),
    prisma.crmContact.count({ where }),
    // the «Late» chip: counted over EVERY matching file (same filters + the late rule), not over the rows shown
    prisma.crmContact.count({ where: { AND: [...filters, lateWhere] } }),
  ])
  const owners = await staffNames(rows.map((r) => r.ownerId).filter((x): x is string => !!x))
  const shaped = rows.map((r) => ({ ...r, heat: heatOf(r.score), step: stepFor(r, now, s), owner: r.ownerId ? owners.get(r.ownerId) ?? null : null }))
  return { total, lateCount, rows: q.q || q.status || q.kind ? shaped : workOrder(shaped).concat(shaped.filter((r) => r.step.key === 'NONE')) }
}

/** S2665: what the staff wrote on a child of this family: do not contact / a child passed away. */
async function familyStop(guardianId: string | null): Promise<'DECEASED' | 'NO_CONTACT' | null> {
  if (!guardianId) return null
  const kids = await prisma.student.findMany({ where: { guardians: { some: { id: guardianId } } }, select: { id: true } })
  const kinds = [...(await (await import('@/lib/students/stop')).stopKinds(kids.map((k) => k.id))).values()]
  return kinds.includes('DECEASED') ? 'DECEASED' : kinds.includes('NO_CONTACT') ? 'NO_CONTACT' : null
}

export async function getContact(user: User, id: string) {
  const c = await prisma.crmContact.findFirst({ where: { AND: [{ id }, await whereFor(user)] } })
  if (!c) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
  const s = await crmSettings()
  const [events, tasks, opps] = await Promise.all([
    prisma.crmEvent.findMany({ where: { contactId: id }, orderBy: { at: 'desc' }, take: 100 }),
    prisma.crmTask.findMany({ where: { contactId: id }, orderBy: [{ doneAt: 'asc' }, { dueAt: 'asc' }], take: 50 }),
    prisma.crmOpportunity.findMany({ where: { contactId: id }, orderBy: { createdAt: 'desc' } }),
  ])
  // people by their names, never by their e-mail (final test 14/12)
  const names = await staffNames([c.ownerId, ...events.map((e) => e.byUserId)].filter((x): x is string => !!x))
  const forms = await prisma.formResponse.findMany({ where: { OR: [{ phone: c.phone ?? '-' }, ...(c.guardianId ? [{ guardianId: c.guardianId }] : [])] }, select: { id: true, formId: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 20 })
  const formNames = await prisma.formDef.findMany({ where: { id: { in: forms.map((f) => f.formId) } }, select: { id: true, titleEn: true, titleAr: true } })
  return {
    ...c, familyStop: await familyStop(c.guardianId), waits: await waitsOf(c.guardianId), heat: heatOf(c.score), step: stepFor(c, new Date(), s), owner: c.ownerId ? { id: c.ownerId, displayName: names.get(c.ownerId) ?? null } : null,
    events: events.map((e) => ({ ...e, by: e.byUserId ? names.get(e.byUserId) ?? null : null })),
    tasks, opportunities: opps,
    forms: forms.map((f) => ({ ...f, title: formNames.find((n) => n.id === f.formId) ?? null })),
  }
}

export type ActionInput =
  | { type: 'ACTIVITY'; channel: 'CALL' | 'WHATSAPP' | 'NOTE'; outcome?: (typeof OUTCOMES)[number] | null; note?: string | null }
  | { type: 'NOT_NOW'; until: string; note?: string | null }
  | { type: 'LOST'; reason: (typeof LOST_REASONS)[number]; note?: string | null }
  | { type: 'REOPEN' }
  | { type: 'ASSIGN'; userId: string | null }
  | { type: 'TASK'; title: string; dueAt: string; assignedToId?: string | null }
  | { type: 'TASK_DONE'; taskId: string }
  | { type: 'EDIT'; name?: string; orgName?: string | null; email?: string | null; kind?: Kind; campusId?: string | null; note?: string | null }

/** The same call in the contact log of the children who wait, so the desk sees it on the queue (never back into this file). */
async function mirrorCall(guardianId: string | null, channel: 'CALL' | 'WHATSAPP', outcome: string | null, note: string | null, userId: string) {
  const waits = await waitsOf(guardianId)
  for (const studentId of new Set(waits.map((w) => w.studentId))) {
    // an answer about waiting moves the queue exactly like a call from the list itself
    const queued = outcome === 'NO_ANSWER' || outcome === 'INTERESTED' ? outcome : null
    if (queued) {
      const { logCall } = await import('@/lib/waiting/calls')
      await logCall({ entryId: waits.find((w) => w.studentId === studentId)!.id, studentId, outcome: queued, note: note ?? undefined, userId, channel, fromCrm: true }).catch((e) => console.error('[CRM_CALL]', e))
      continue
    }
    await logContact({ studentId, guardianId, channel, reason: 'WAITING', summary: note || (outcome === 'NO_ANSWER' ? 'No answer · ماردوش' : 'Contacted · اتكلموا'), userId, fromCrm: true }).catch((e) => console.error('[CRM_CALL]', e))
  }
}

export async function act(user: User, id: string, a: ActionInput) {
  const c = await prisma.crmContact.findFirst({ where: { AND: [{ id }, await whereFor(user)] } })
  if (!c) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
  const now = new Date()
  switch (a.type) {
    case 'ACTIVITY': {
      const kind = a.channel === 'NOTE' ? 'NOTE' : a.channel === 'CALL' ? 'CALL' : 'WHATSAPP'
      await prisma.crmEvent.create({ data: { contactId: id, kind, outcome: a.outcome ?? null, note: a.note ?? null, byUserId: user.id } })
      if (a.outcome === 'INTERESTED') await prisma.crmEvent.create({ data: { contactId: id, kind: 'REPLY', byUserId: user.id } })
      if (a.channel !== 'NOTE') await prisma.crmContact.update({ where: { id }, data: { lastContactAt: now, ...(c.firstContactAt ? {} : { firstContactAt: now }) } })
      if (a.channel !== 'NOTE') await mirrorCall(c.guardianId, a.channel, a.outcome ?? null, a.note ?? null, user.id)
      break
    }
    case 'NOT_NOW': {
      const until = new Date(a.until)
      if (Number.isNaN(until.getTime()) || until < now) throw new CrmError('INVALID', 'Choose a day after today · اختار يوم بعد النهارده')
      await prisma.crmContact.update({ where: { id }, data: { status: 'NOT_NOW', notNowUntil: until } })
      await prisma.crmEvent.create({ data: { contactId: id, kind: 'NOT_NOW', note: a.note ?? null, byUserId: user.id } })
      break
    }
    case 'LOST':
      await prisma.crmContact.update({ where: { id }, data: { status: 'LOST', lostReason: a.reason } })
      await prisma.crmEvent.create({ data: { contactId: id, kind: 'LOST', outcome: a.reason.slice(0, 16), note: a.note ?? null, byUserId: user.id } })
      break
    case 'REOPEN':
      await prisma.crmContact.update({ where: { id }, data: { status: 'OPEN', notNowUntil: null, lostReason: null } })
      await prisma.crmEvent.create({ data: { contactId: id, kind: 'REOPENED', byUserId: user.id } })
      break
    case 'ASSIGN':
      await prisma.crmContact.update({ where: { id }, data: { ownerId: a.userId } })
      await prisma.crmEvent.create({ data: { contactId: id, kind: 'ASSIGNED', refType: 'USER', refId: a.userId, byUserId: user.id } })
      if (a.userId && a.userId !== user.id) await notifyUsers([a.userId], 'CRM_LEAD', { title: `Given to you: ${c.name}`, message: 'A contact was given to you', titleAr: `اتوزّع عليك: ${c.name}`, messageAr: 'عميل اتوزّع عليك', relatedId: id })
      break
    case 'TASK': {
      const due = new Date(a.dueAt)
      if (Number.isNaN(due.getTime())) throw new CrmError('INVALID', 'Choose the day · اختار اليوم')
      await prisma.crmTask.create({ data: { contactId: id, title: a.title.slice(0, 200), dueAt: due, assignedToId: a.assignedToId ?? c.ownerId ?? user.id, createdById: user.id } })
      break
    }
    case 'TASK_DONE':
      await prisma.crmTask.updateMany({ where: { id: a.taskId, contactId: id }, data: { doneAt: now } })
      break
    case 'EDIT':
      // S1322: a file moves only to a branch the person works in (no branch = everyone sees it: all-places staff only)
      if (a.campusId !== undefined) await mayPlaceAt(user, a.campusId)
      await prisma.crmContact.update({ where: { id }, data: {
        ...(a.name ? { name: a.name.slice(0, 160) } : {}), ...(a.orgName !== undefined ? { orgName: a.orgName } : {}), ...(a.email !== undefined ? { email: a.email } : {}),
        ...(a.kind && (KINDS as readonly string[]).includes(a.kind) ? { kind: a.kind } : {}), ...(a.campusId !== undefined ? { campusId: a.campusId } : {}), ...(a.note !== undefined ? { note: a.note } : {}),
      } })
      break
  }
  await refresh(id)
  return getContact(user, id)
}

// ── late first contacts → the manager; «your work today» ────────────────────

/** Files nobody contacted within the deadline: tell the managers of the place once (daily job + counts). */
export async function escalateLate() {
  const now = new Date()
  const late = await prisma.crmContact.findMany({ where: { status: 'OPEN', firstContactAt: null, firstDueAt: { lt: now }, escalatedAt: null }, select: { id: true, name: true, campusId: true }, take: 200 })
  for (const c of late) {
    const managers = await prisma.user.findMany({ where: { isActive: true, OR: [{ role: { in: ['SUPER_ADMIN', 'ADMIN'] as never[] } }, { role: 'BRANCH_MANAGER' as never, ...(c.campusId ? { OR: staffOfPlaceOptions([c.campusId]) } : {}) }] } as never, select: { id: true } })
    await notifyUsers(managers.map((m) => m.id), 'CRM_LEAD', { title: `Nobody contacted ${c.name} in time`, message: 'Late first contact', titleAr: `ماحدش كلّم ${c.name} في المعاد`, messageAr: 'أول تواصل متأخر', relatedId: c.id })
    await prisma.crmContact.update({ where: { id: c.id }, data: { escalatedAt: now } })
  }
  return late.length
}

export async function todayCounts(user: User) {
  const now = new Date()
  const base = await whereFor(user)
  const [late, mine, tasks] = await Promise.all([
    prisma.crmContact.count({ where: { AND: [base, { status: 'OPEN', firstContactAt: null, firstDueAt: { lt: now } }] } }),
    prisma.crmContact.count({ where: { ownerId: user.id, status: 'OPEN', firstContactAt: null } }),
    prisma.crmTask.count({ where: { assignedToId: user.id, doneAt: null, dueAt: { lte: new Date(now.getTime() + 86_400_000) } } }),
  ])
  return { late, mine, tasks }
}

/** Families whose «not now» day came: back to open (daily job). */
export async function wakeNotNow() {
  const r = await prisma.crmContact.updateMany({ where: { status: 'NOT_NOW', notNowUntil: { lte: new Date() } }, data: { status: 'OPEN' } })
  return r.count
}

/** A call / WhatsApp logged elsewhere (child's page, waiting list): one line here, and the family counts as contacted. */
export async function contactedFamily(v: { studentId: string; guardianId?: string | null; channel: 'CALL' | 'WHATSAPP'; outcome: 'ANSWERED' | 'NO_ANSWER' | null; note: string; userId: string | null; logId: string }) {
  const c = await prisma.crmContact.findFirst({ where: { guardianId: v.guardianId ?? { in: (await guardiansOf([v.studentId])).map((g) => g.id) } }, select: { id: true, firstContactAt: true } })
  if (!c) return
  const now = new Date()
  await prisma.crmEvent.create({ data: { contactId: c.id, kind: v.channel, outcome: v.outcome, note: v.note, refType: 'CONTACT_LOG', refId: v.logId, byUserId: v.userId } })
  await prisma.crmContact.update({ where: { id: c.id }, data: { lastContactAt: now, ...(c.firstContactAt ? {} : { firstContactAt: now }) } })
  await refresh(c.id)
}

/** S2053: a line in the family's customer file from another system (e.g. a seat offer). kind NOTE = never moves the journey. Never throws. */
export async function familyNote(studentId: string, note: string, ref: { type: string; id: string }, userId: string | null = null) {
  try {
    const files = await prisma.crmContact.findMany({ where: { guardianId: { in: (await guardiansOf([studentId])).map((g) => g.id) } }, select: { id: true } })
    for (const f of files) await prisma.crmEvent.create({ data: { contactId: f.id, kind: 'NOTE', note: note.slice(0, 1000), refType: ref.type.slice(0, 20), refId: ref.id.slice(0, 40), byUserId: userId } })
    return files.length
  } catch (e) { console.error('[CRM_NOTE]', e); return 0 }
}

const guardiansOf = (studentIds: string[]) => prisma.guardian.findMany({ where: { students: { some: { id: { in: studentIds } } } }, select: { id: true } })

/** A child joined or left a queue: the stage of his family's file follows at once. Never throws. */
export async function refreshFamilies(studentIds: string[]) {
  try {
    const files = await prisma.crmContact.findMany({ where: { guardianId: { in: (await guardiansOf(studentIds)).map((g) => g.id) } }, select: { id: true } })
    for (const f of files) await refresh(f.id)
  } catch (e) { console.error('[CRM_WAITING]', e) }
}

/** The family's children in the waiting list, for its file. */
async function waitsOf(guardianId: string | null) {
  if (!guardianId) return []
  const rows = await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', student: { guardians: { some: { id: guardianId } } } }, orderBy: { createdAt: 'asc' }, select: { id: true, studentId: true, subjectId: true, levelId: true, campusId: true, createdAt: true, student: { select: { firstName: true } }, subject: { select: { name: true } }, level: { select: { name: true } }, campus: { select: { name: true } } } })
  return rows.map((r) => ({ id: r.id, studentId: r.studentId, child: r.student.firstName, course: [r.subject.name, r.level?.name].filter(Boolean).join(' — '), branch: r.campus.name, since: r.createdAt, queue: queueKey(r.campusId, r.subjectId, r.levelId) }))
}

export async function contactOfGuardian(guardianId: string) {
  return (await prisma.crmContact.findFirst({ where: { guardianId }, select: { id: true } }))?.id ?? null
}

/** Daily: late first contacts → managers, «not now» days that came, fresh journey / 🔥 for open files (🔥 fades with time). */
export async function crmDailyJob() {
  const escalated = await escalateLate()
  const woke = await wakeNotNow()
  const open = await prisma.crmContact.findMany({ where: { status: { in: ['OPEN', 'NOT_NOW'] } }, select: { id: true }, orderBy: { updatedAt: 'asc' }, take: 1000 })
  for (const c of open) await refresh(c.id)
  return { escalated, woke, refreshed: open.length }
}

/** Old website requests + online applications → CRM files (once; the same mobile is one file). */
export async function importOld(byUserId: string) {
  let made = 0
  const inq = await prisma.landingInquiry.findMany({ select: { id: true, name: true, phone: true, email: true, organisation: true, kind: true, message: true, createdAt: true }, orderBy: { createdAt: 'asc' }, take: 5000 })
  for (const q of inq) {
    if (!q.phone || (await prisma.crmEvent.findFirst({ where: { refType: 'LANDING_INQUIRY', refId: q.id }, select: { id: true } }))) continue
    const kind = q.kind === 'SCHOOL' ? 'SCHOOL' : q.kind === 'PARTNER' ? 'PARTNER' : q.kind === 'PRODUCT' ? 'CUSTOMER' : q.kind === 'SOLUTION' ? 'COMPANY' : 'FAMILY'
    if (await touchContact({ kind, name: q.name, orgName: q.organisation, phone: q.phone, email: q.email, source: 'WEBSITE', byUserId, event: { kind: 'FORM', refType: 'LANDING_INQUIRY', refId: q.id, note: q.message?.slice(0, 1000) || null } })) made++
  }
  return { made }
}
