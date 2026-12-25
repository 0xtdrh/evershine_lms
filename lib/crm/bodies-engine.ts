/**
 * Item 6 batch 6-5 (owner 1/12): schools / companies / partners — deals in the manager's stages, price offers sent as a
 * link (opened? accepted?), a won deal becomes a partner (partners system); family care — health («at risk»), win-back
 * (stopped 30–365 days ago), ambassadors (from referrals).
 */
import { stopKinds } from '@/lib/students/stop'
import { noWinBack } from '@/lib/students/stop-rules'
import { createHash, randomBytes } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { takeNumber } from '@/lib/ids/counter'
import { cairoToday } from '@/lib/dates/cairo'
import { notifyUsers } from '@/lib/notifications/events'
import { loadPlaces } from '@/lib/places/server'
import type { Places } from '@/lib/places/rules'
import { CrmError, crmSettings, refresh, touchContact } from './engine'
import { familyHealth, forecast, quoteExpired, quoteTotals, winBackDue, type QuoteLine } from './bodies'

type User = { id: string; role: string }
const sha = (t: string) => createHash('sha256').update(t).digest('hex')
const ORG_KINDS = ['SCHOOL', 'COMPANY', 'PARTNER', 'SPONSOR', 'CUSTOMER']

async function contactFor(user: User, id: string) {
  const p = await loadPlaces(user)
  const c = await prisma.crmContact.findFirst({ where: { id, ...(p.all ? {} : { OR: [{ campusId: null }, { campusId: { in: p.campusIds } }, { ownerId: user.id }] }) } })
  if (!c) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
  return c
}

// ── deals ────────────────────────────────────────────────────────────────────

export async function listDeals(user: User, q: { owner?: string; status?: string } = {}) {
  const p = await loadPlaces(user)
  const s = await crmSettings()
  const status = q.status || 'OPEN'
  // the place / owner filter now sits in the query (it ran AFTER the 300-row cap, so deals of other places took rows
  // and the numbers were short): no relation in the schema, so the files allowed are looked up first
  const contactWhere = { ...(p.all ? {} : { OR: [{ campusId: null }, { campusId: { in: p.campusIds } }, { ownerId: user.id }] }), ...(q.owner === 'me' ? { ownerId: user.id } : {}) }
  let where: { status: string; contactId?: { in: string[] } } = { status }
  if (Object.keys(contactWhere).length) {
    const withDeals = (await prisma.crmOpportunity.groupBy({ by: ['contactId'], where: { status } })).map((g) => g.contactId)
    const allowed = await prisma.crmContact.findMany({ where: { id: { in: withDeals }, ...contactWhere }, select: { id: true } })
    where = { status, contactId: { in: allowed.map((c) => c.id) } }
  }
  const [deals, groups] = await Promise.all([
    prisma.crmOpportunity.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 300 }),
    // the numbers (forecast + per stage) over EVERY matching deal; by chance too, so «expected» stays exact
    prisma.crmOpportunity.groupBy({ by: ['stage', 'chance'], where, _count: { _all: true }, _sum: { value: true } }),
  ])
  const contacts = await prisma.crmContact.findMany({
    where: { id: { in: [...new Set(deals.map((d) => d.contactId))] } },
    select: { id: true, name: true, orgName: true, kind: true, ownerId: true, phone: true },
  })
  const rows = deals.filter((d) => contacts.some((c) => c.id === d.contactId)).map((d) => ({ ...d, value: d.value == null ? null : Number(d.value), contact: contacts.find((c) => c.id === d.contactId)! }))
  const byStage: Record<string, number> = {}
  let count = 0
  let total = 0
  let expected = 0
  for (const g of groups) {
    const n = g._count._all
    const v = Number(g._sum.value ?? 0)
    count += n
    total += v
    expected += (v * g.chance) / 100
    if (g.stage) byStage[g.stage] = (byStage[g.stage] ?? 0) + n
  }
  // same answer as the pure `forecast` (open deals only), counted in the database
  const fc = status === 'OPEN' ? { count, total, expected: Math.round(expected) } : forecast([])
  return { stages: s.bodyStages, rows, forecast: fc, counts: { all: count, byStage } }
}

export async function saveDeal(user: User, contactId: string, v: { id?: string | null; title: string; value?: number | null; stage?: string | null; expectedAt?: string | null }) {
  const c = await contactFor(user, contactId)
  const stages = (await crmSettings()).bodyStages
  const stage = stages.find((x) => x.key === v.stage) ?? stages[0]
  const data = { title: v.title.slice(0, 200), value: v.value ?? null, stage: stage.key, chance: stage.chance, expectedAt: v.expectedAt ? new Date(v.expectedAt) : null }
  if (v.id) {
    const d = await prisma.crmOpportunity.findFirst({ where: { id: v.id, contactId: c.id } })
    if (!d) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
    if (d.status !== 'OPEN') throw new CrmError('INVALID', 'This deal is closed · الصفقة دي اتقفلت')
    await prisma.crmOpportunity.update({ where: { id: d.id }, data })
    if (d.stage !== stage.key) await prisma.crmEvent.create({ data: { contactId: c.id, kind: 'NOTE', note: `${stage.ar} · ${stage.en}`, refType: 'DEAL', refId: d.id, byUserId: user.id } })
    return d.id
  }
  const d = await prisma.crmOpportunity.create({ data: { ...data, contactId: c.id, createdById: user.id } })
  await prisma.crmEvent.create({ data: { contactId: c.id, kind: 'NOTE', note: `${v.title}`, refType: 'DEAL', refId: d.id, byUserId: user.id } })
  return d.id
}

const PARTNER_KIND: Record<string, string> = { SCHOOL: 'SCHOOL', COMPANY: 'COMPANY', PARTNER: 'CENTER', SPONSOR: 'OTHER', CUSTOMER: 'OTHER' }

/** Won → the contact becomes a partner (or is linked to the partner of the same name); lost keeps the reason. */
export async function closeDeal(user: User, contactId: string, dealId: string, result: 'WON' | 'LOST', reason?: string | null) {
  const c = await contactFor(user, contactId)
  const d = await prisma.crmOpportunity.findFirst({ where: { id: dealId, contactId: c.id, status: 'OPEN' } })
  if (!d) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
  await prisma.crmOpportunity.update({ where: { id: d.id }, data: { status: result, chance: result === 'WON' ? 100 : 0 } })
  await prisma.crmEvent.create({ data: { contactId: c.id, kind: result === 'WON' ? 'NOTE' : 'LOST', outcome: result === 'LOST' ? (reason ?? 'OTHER').slice(0, 16) : null, note: `${result === 'WON' ? '🏆' : '✖️'} ${d.title}`, refType: 'DEAL', refId: d.id, byUserId: user.id } })
  return { partnerId: c.partnerId }
}

export async function makePartner(user: User, contactId: string) {
  const c = await contactFor(user, contactId)
  if (!ORG_KINDS.includes(c.kind)) throw new CrmError('INVALID', 'Only schools / companies / partners · للمدارس والشركات والشركاء بس')
  if (c.partnerId) return { partnerId: c.partnerId, made: false }
  const name = (c.orgName || c.name).trim()
  let partnerId = (await prisma.partner.findFirst({ where: { name }, select: { id: true } }))?.id ?? null
  let made = false
  if (!partnerId) {
    const { savePartner } = await import('@/lib/partners/engine')
    const r = await savePartner(user.id, null, { name, kind: PARTNER_KIND[c.kind] ?? 'OTHER', contactName: c.name, contactPhone: c.phone, contactEmail: c.email, notes: c.note })
    if (!r.ok) throw new CrmError('INVALID', (r as { message: string }).message)
    partnerId = r.value.id
    made = true
  }
  await prisma.crmContact.update({ where: { id: c.id }, data: { partnerId, status: 'WON' } })
  await prisma.crmEvent.create({ data: { contactId: c.id, kind: 'NOTE', note: '🤝 Partner · بقى شريك', refType: 'PARTNER', refId: partnerId, byUserId: user.id } })
  return { partnerId, made }
}

// ── price offers ─────────────────────────────────────────────────────────────

export type QuoteInput = { title: string; lines: QuoteLine[]; discount?: number; validUntil?: string | null; note?: string | null; opportunityId?: string | null }

export async function saveQuote(user: User, contactId: string, id: string | null, v: QuoteInput) {
  const c = await contactFor(user, contactId)
  const t = quoteTotals(v.lines, v.discount ?? 0)
  const data = { title: v.title.slice(0, 200), lines: v.lines as object, discount: t.discount, total: t.total, validUntil: v.validUntil ? new Date(`${v.validUntil}T00:00:00Z`) : null, note: v.note ?? null, opportunityId: v.opportunityId ?? null }
  if (id) {
    const q = await prisma.crmQuote.findFirst({ where: { id, contactId: c.id } })
    if (!q) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
    if (['ACCEPTED', 'DECLINED'].includes(q.status)) throw new CrmError('INVALID', 'Already answered: make a new offer · العرض اترد عليه: اعمل عرض جديد')
    await prisma.crmQuote.update({ where: { id }, data })
    return id
  }
  const year = cairoToday().slice(0, 4)
  const number = await takeNumber(prisma, { prefix: `TN-QUO-${year}-`, pad: 5, table: 'CrmQuote', column: 'number' })
  const q = await prisma.crmQuote.create({ data: { ...data, number, contactId: c.id, createdById: user.id } })
  return q.id
}

/** A link for the customer (a new link stops the old one). The deal moves to the «offer» stage if there is one. */
export async function sendQuote(user: User, contactId: string, id: string, origin: string) {
  const c = await contactFor(user, contactId)
  const q = await prisma.crmQuote.findFirst({ where: { id, contactId: c.id } })
  if (!q) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
  if (['ACCEPTED', 'DECLINED'].includes(q.status)) throw new CrmError('INVALID', 'Already answered · العرض اترد عليه')
  const token = randomBytes(18).toString('base64url')
  await prisma.crmQuote.update({ where: { id }, data: { tokenHash: sha(token), status: q.status === 'VIEWED' ? 'VIEWED' : 'SENT', sentAt: new Date() } })
  if (q.opportunityId) {
    const offer = (await crmSettings()).bodyStages.find((s) => s.key === 'OFFER')
    if (offer) await prisma.crmOpportunity.updateMany({ where: { id: q.opportunityId, status: 'OPEN' }, data: { stage: offer.key, chance: offer.chance } })
  }
  await prisma.crmEvent.create({ data: { contactId: c.id, kind: 'WHATSAPP', note: `${q.number} · ${q.title}`, refType: 'QUOTE', refId: q.id, byUserId: user.id } })
  await prisma.crmContact.update({ where: { id: c.id }, data: { lastContactAt: new Date(), ...(c.firstContactAt ? {} : { firstContactAt: new Date() }) } })
  const link = `${origin}/q/${token}`
  const text = `${c.name}، أهلاً بحضرتك 👋\nده عرض السعر من TechNova (${q.number}):\n${link}\nتقدر توافق أو تبعت ملاحظاتك من نفس الصفحة.`
  return { link, whatsapp: c.phone ? `https://wa.me/${c.phone.replace(/^0/, '20').replace(/\D/g, '')}?text=${encodeURIComponent(text)}` : null }
}

/** The customer opens the link: the offer (no staff data) + it is marked opened (the owner hears the first time). */
export async function publicQuote(token: string) {
  const q = await prisma.crmQuote.findUnique({ where: { tokenHash: sha(token) } })
  if (!q) return null
  const c = await prisma.crmContact.findUnique({ where: { id: q.contactId }, select: { name: true, orgName: true, ownerId: true } })
  if (q.status === 'SENT') {
    await prisma.crmQuote.update({ where: { id: q.id }, data: { status: 'VIEWED', viewedAt: new Date(), viewCount: { increment: 1 } } })
    await prisma.crmEvent.create({ data: { contactId: q.contactId, kind: 'VISIT', note: `👀 ${q.number}`, refType: 'QUOTE', refId: q.id } })
    if (c?.ownerId) await notifyUsers([c.ownerId], 'CRM_LEAD', { title: `Offer opened: ${c.orgName || c.name}`, message: q.number, titleAr: `العرض اتفتح: ${c.orgName || c.name}`, messageAr: q.number, relatedId: q.contactId })
    await refresh(q.contactId)
  } else await prisma.crmQuote.update({ where: { id: q.id }, data: { viewCount: { increment: 1 } } })
  return {
    number: q.number, title: q.title, lines: q.lines as QuoteLine[], discount: Number(q.discount), total: Number(q.total), validUntil: q.validUntil?.toISOString().slice(0, 10) ?? null,
    note: q.note, status: q.status === 'SENT' ? 'VIEWED' : q.status, to: c ? (c.orgName ? `${c.name} — ${c.orgName}` : c.name) : '', createdAt: q.createdAt.toISOString().slice(0, 10),
    expired: !['ACCEPTED', 'DECLINED'].includes(q.status) && quoteExpired(q.validUntil, new Date()), decidedName: q.decidedName,
  }
}

export async function decideQuote(token: string, v: { answer: 'ACCEPT' | 'DECLINE'; name: string; note?: string | null }) {
  const q = await prisma.crmQuote.findUnique({ where: { tokenHash: sha(token) } })
  if (!q) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
  if (['ACCEPTED', 'DECLINED'].includes(q.status)) throw new CrmError('INVALID', 'Already answered · اترد عليه قبل كده')
  if (quoteExpired(q.validUntil, new Date())) throw new CrmError('INVALID', 'This offer has expired: ask us for a new one · العرض ده انتهى: اطلب عرض جديد')
  const status = v.answer === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED'
  // hunt 8/12: the first answer wins (accept + decline at the same moment can no longer overwrite each other)
  const won = await prisma.crmQuote.updateMany({ where: { id: q.id, status: { notIn: ['ACCEPTED', 'DECLINED'] } }, data: { status, decidedAt: new Date(), decidedName: v.name.slice(0, 120), decidedNote: v.note ?? null } })
  if (won.count !== 1) throw new CrmError('INVALID', 'Already answered · اترد عليه قبل كده')
  await prisma.crmEvent.create({ data: { contactId: q.contactId, kind: v.answer === 'ACCEPT' ? 'REPLY' : 'NOTE', note: `${v.answer === 'ACCEPT' ? '✅' : '✖️'} ${q.number} — ${v.name}${v.note ? `: ${v.note}` : ''}`.slice(0, 1000), refType: 'QUOTE', refId: q.id } })
  const c = await prisma.crmContact.findUnique({ where: { id: q.contactId }, select: { name: true, orgName: true, ownerId: true } })
  if (c?.ownerId) await notifyUsers([c.ownerId], 'CRM_LEAD', { title: `Offer ${status === 'ACCEPTED' ? 'accepted' : 'declined'}: ${c.orgName || c.name}`, message: q.number, titleAr: `العرض ${status === 'ACCEPTED' ? 'اتقبل' : 'اترفض'}: ${c.orgName || c.name}`, messageAr: q.number, relatedId: q.contactId })
  // events batch 4 (S1234): the offer of a private event agrees it by itself
  await (await import('@/lib/events/partner-desk')).quoteAnswered(q.id, status === 'ACCEPTED').catch((err) => console.error('[EVENT_QUOTE]', err))
  await refresh(q.contactId)
  return { status }
}

export async function quotesOf(contactId: string) {
  const rows = await prisma.crmQuote.findMany({ where: { contactId }, orderBy: { createdAt: 'desc' }, take: 30 })
  return rows.map((q) => ({ ...q, discount: Number(q.discount), total: Number(q.total), tokenHash: undefined, sent: !!q.tokenHash }))
}

// ── family care ──────────────────────────────────────────────────────────────

/** Families learning now in the person's places, with their health; the «at risk» ones first. */
export async function familiesHealth(user: User, onlyRisk = false, places?: Places) {
  const p = places ?? await loadPlaces(user)
  const today = new Date(`${cairoToday()}T00:00:00Z`)
  const since28 = new Date(today.getTime() - 28 * 86_400_000), since60 = new Date(today.getTime() - 60 * 86_400_000)
  const enr = await prisma.studentEnrollment.findMany({
    where: { status: 'ACTIVE', student: { isActive: true, ...(p.all ? {} : { campusId: { in: p.campusIds } }) } },
    select: { id: true, studentId: true, student: { select: { firstName: true, lastName: true, guardians: { select: { id: true, firstName: true, lastName: true, phoneNumber: true } } } } },
    take: 3000,
  })
  const studentIds = [...new Set(enr.map((e) => e.studentId))]
  const [att, last, overdue, complaints, ratings, renewNo, events, unhappy, noGuarantee, quiet] = await Promise.all([
    prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId', 'status'], where: { studentEnrollmentId: { in: enr.map((e) => e.id) }, attendanceDate: { gte: since28 } }, _count: { _all: true } }),
    prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId'], where: { studentEnrollmentId: { in: enr.map((e) => e.id) }, status: { in: ['PRESENT', 'LATE'] } }, _max: { attendanceDate: true } }),
    prisma.feeInvoice.groupBy({ by: ['studentId'], where: { studentId: { in: studentIds }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: today } }, _min: { dueDate: true } }),
    prisma.complaint.groupBy({ by: ['studentId'], where: { studentId: { in: studentIds }, status: { in: ['NEW', 'IN_PROGRESS', 'PENDING'] } }, _count: { _all: true } }),
    prisma.sessionFeedback.groupBy({ by: ['studentId'], where: { studentId: { in: studentIds }, rating: { lte: 2 }, createdAt: { gte: since60 } }, _count: { _all: true } }),
    prisma.renewalRequest.findMany({ where: { studentId: { in: studentIds }, status: 'NO' }, select: { studentId: true } }),
    prisma.eventAttendee.findMany({ where: { studentId: { in: studentIds }, checkins: { some: { at: { gte: since60 } } } }, select: { studentId: true } }),
    prisma.complaint.findMany({ where: { studentId: { in: studentIds }, OR: [{ handlingRating: { lte: 2 } }, { satisfied: false }], updatedAt: { gte: since60 } }, select: { studentId: true } }),
    prisma.guaranteeAnswer.findMany({ where: { studentId: { in: studentIds }, answer: 'UNHAPPY', createdAt: { gte: since60 } }, select: { studentId: true } }),
    prisma.learningFollowUp.findMany({ where: { studentId: { in: studentIds }, stage: { gte: 3 } }, select: { studentId: true } }),
  ])
  // one row per family (the first guardian), all its learning children together
  const fam = new Map<string, { guardianId: string; name: string; phone: string; children: Set<string>; enrolments: string[]; students: Set<string> }>()
  for (const e of enr) {
    const g = e.student.guardians[0]
    if (!g) continue
    const f = fam.get(g.id) ?? { guardianId: g.id, name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, children: new Set<string>(), enrolments: [], students: new Set<string>() }
    f.children.add(e.student.firstName); f.enrolments.push(e.id); f.students.add(e.studentId)
    fam.set(g.id, f)
  }
  const rows = [...fam.values()].map((f) => {
    const a = att.filter((x) => f.enrolments.includes(x.studentEnrollmentId))
    const total = a.reduce((s, x) => s + x._count._all, 0)
    const present = a.filter((x) => x.status === 'PRESENT' || x.status === 'LATE').reduce((s, x) => s + x._count._all, 0)
    const lastAt = last.filter((x) => f.enrolments.includes(x.studentEnrollmentId)).map((x) => x._max.attendanceDate?.getTime() ?? 0).reduce((m, x) => Math.max(m, x), 0)
    const due = overdue.filter((x) => f.students.has(x.studentId)).map((x) => x._min.dueDate?.getTime() ?? Infinity).reduce((m, x) => Math.min(m, x), Infinity)
    const h = familyHealth({
      attendancePct: total ? Math.round((present / total) * 100) : null,
      overdueDays: Number.isFinite(due) ? Math.floor((today.getTime() - due) / 86_400_000) : 0,
      openComplaints: complaints.filter((x) => x.studentId && f.students.has(x.studentId)).reduce((s, x) => s + x._count._all, 0),
      lowRatings: ratings.filter((x) => f.students.has(x.studentId)).reduce((s, x) => s + x._count._all, 0),
      badlyClosed: unhappy.some((x) => !!x.studentId && f.students.has(x.studentId)), guaranteeNo: noGuarantee.some((x) => f.students.has(x.studentId)), quiet: quiet.some((x) => f.students.has(x.studentId)),
      renewalNo: renewNo.some((x) => f.students.has(x.studentId)),
      cameToEvent: events.some((x) => x.studentId && f.students.has(x.studentId)),
      daysSinceAttended: lastAt ? Math.floor((today.getTime() - lastAt) / 86_400_000) : null,
    })
    return { guardianId: f.guardianId, name: f.name, phone: f.phone, children: [...f.children], ...h }
  }).filter((r) => !onlyRisk || r.level === 'RISK').sort((a, b) => a.score - b.score)
  return { rows: rows.slice(0, 300), counts: { RISK: rows.filter((r) => r.level === 'RISK').length, WATCH: rows.filter((r) => r.level === 'WATCH').length, OK: rows.filter((r) => r.level === 'OK').length } }
}

/** Families who learned with us and stopped 30–365 days ago (no active group now). */
export async function winBackList(user: User, places?: Places) {
  const p = places ?? await loadPlaces(user)
  const now = new Date()
  // «stopped» = the last attended session (no end date is stored on an enrolment), like the business-growth screen
  const recs = await prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId'], where: { attendanceDate: { gte: new Date(now.getTime() - 366 * 86_400_000) }, status: { in: ['PRESENT', 'LATE'] } }, _max: { attendanceDate: true } })
  const enrs = await prisma.studentEnrollment.findMany({ where: { id: { in: recs.map((r) => r.studentEnrollmentId) }, student: { isActive: true, ...(p.all ? {} : { campusId: { in: p.campusIds } }) } }, select: { id: true, studentId: true } })
  const lastBy = new Map<string, Date>()
  for (const e of enrs) {
    const at = recs.find((r) => r.studentEnrollmentId === e.id)?._max.attendanceDate
    if (at && (!lastBy.has(e.studentId) || lastBy.get(e.studentId)! < at)) lastBy.set(e.studentId, at)
  }
  const ended = [...lastBy.entries()].map(([studentId, at]) => ({ studentId, _max: { updatedAt: at as Date | null } }))
  const active = new Set((await prisma.studentEnrollment.findMany({ where: { studentId: { in: ended.map((e) => e.studentId) }, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never[] } }, select: { studentId: true } })).map((x) => x.studentId))
  const stops = await stopKinds(ended.map((e) => e.studentId))
  const due = ended.filter((e) => !noWinBack(stops.get(e.studentId)) && winBackDue(e._max.updatedAt, active.has(e.studentId), now))
  const students = await prisma.student.findMany({ where: { id: { in: due.map((d) => d.studentId) } }, select: { id: true, firstName: true, guardians: { select: { id: true, firstName: true, lastName: true, phoneNumber: true } } } })
  const fam = new Map<string, { guardianId: string; name: string; phone: string; children: string[]; stoppedAt: string }>()
  for (const s of students) {
    const g = s.guardians[0]
    if (!g) continue
    const at = due.find((d) => d.studentId === s.id)!._max.updatedAt!.toISOString().slice(0, 10)
    const f = fam.get(g.id) ?? { guardianId: g.id, name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, children: [], stoppedAt: at }
    f.children.push(s.firstName); if (at > f.stoppedAt) f.stoppedAt = at
    fam.set(g.id, f)
  }
  const files = await prisma.crmContact.findMany({ where: { guardianId: { in: [...fam.keys()] } }, select: { id: true, guardianId: true, tags: true } })
  return [...fam.values()].sort((a, b) => b.stoppedAt.localeCompare(a.stoppedAt)).map((f) => {
    const file = files.find((x) => x.guardianId === f.guardianId)
    return { ...f, contactId: file?.id ?? null, following: Array.isArray(file?.tags) && (file!.tags as string[]).includes('WINBACK') }
  })
}

/** «Bring them back»: open (or reopen) the family's CRM file with a win-back tag and a task for the person. */
export async function startWinBack(user: User, guardianId: string) {
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { firstName: true, lastName: true, phoneNumber: true } })
  if (!g) throw new CrmError('NOT_FOUND', 'Not found · مش موجود')
  const id = await touchContact({ kind: 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId, source: 'WINBACK', byUserId: user.id, event: { kind: 'NOTE', note: '↩️ Win back · رجّعهم' } })
  if (!id) throw new CrmError('INVALID', 'No mobile · مفيش موبايل')
  const c = await prisma.crmContact.findUnique({ where: { id }, select: { tags: true, ownerId: true } })
  const tags = Array.from(new Set([...(Array.isArray(c?.tags) ? (c!.tags as string[]) : []), 'WINBACK']))
  await prisma.crmContact.update({ where: { id }, data: { tags, status: 'OPEN', notNowUntil: null, ownerId: c?.ownerId ?? user.id } })
  await prisma.crmTask.create({ data: { contactId: id, title: 'Call to bring them back (new level / offer) · كلّمهم يرجعوا (مستوى جديد / عرض)', dueAt: new Date(Date.now() + 86_400_000), assignedToId: c?.ownerId ?? user.id, createdById: user.id } })
  return { contactId: id }
}

/** Ambassadors: the families who brought the most friends (referrals). S2645: his places; the company team (all places) = everybody. */
export async function ambassadors(user: User) {
  const { referralReport } = await import('@/lib/referrals/engine')
  const p = await loadPlaces(user)
  return referralReport(p.all ? null : p.campusIds)
}
