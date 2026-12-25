/**
 * Partners B3 — registration and reports (pure rules = ./growth-rules.ts):
 *  - the body registers a child / asks for a trial / puts him on its waiting list, one by one or a class list in Excel
 *    (S502, S563, S564): each row is a `PartnerLead` + a CRM file, so our team follows it the normal way;
 *  - «students you brought» + the incentive (S562): families who used the body's link + leads that enrolled;
 *  - the monthly report and the term «impact» report (S499), with the parents' opinion as ONE number (never a comment);
 *  - a request / complaint to TechNova goes into the normal complaints system; notices from us to partners.
 * The body never gets a family's mobile back: what it typed is shown masked.
 */
import { NOT_PAPER } from '@/lib/certificates/title'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { placeOrAllWhere, placeWhere, viewerGroups } from './server'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { touchContact } from '@/lib/crm/engine'
import { createComplaint } from '@/lib/complaints/engine'
import { partnerReport } from '@/lib/partners/insights'
import type { PortalCtx } from './server'
import { teaches } from './rules'
import {
  askProblem, cleanGrowth, countsForIncentive, incentiveDue, LEAD_KINDS, LEAD_STATES, leadOf, maskMobile, monthRange, monthsBack, noticeProblem, openGroupSuggested, readClassList, reportMonth,
  type AskKind, type GrowthSettings, type Lead, type LeadInput, type LeadKind, type LeadState,
} from './growth-rules'

type Fail = { ok: false; code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'FORBIDDEN'; message: string }
export type Outcome<T = unknown> = { ok: true; value: T } | Fail
const bad = (message: string, code: Fail['code'] = 'INVALID'): Fail => ({ ok: false, code, message })
const KEY = 'partners.growth'
const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const canAct = (ctx: PortalCtx) => !ctx.preview && ctx.role !== 'VIEWER'
const DAILY_LEADS = 400

export async function growthSettings(): Promise<GrowthSettings> { return cleanGrowth(await getSetting<unknown>(KEY, null)) }
export async function saveGrowthSettings(userId: string, raw: unknown): Promise<GrowthSettings> {
  const next = cleanGrowth(raw)
  await setSetting(KEY, next, userId)
  return next
}

async function tellStaff(partnerId: string, title: string, titleAr: string, message = '', messageAr = '') {
  try {
    const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, accountManagerId: true } })
    await notifyUsers([...(await usersWithPermission('partners', 'update')), p?.accountManagerId], 'PARTNER_REQUEST', { title, titleAr, message: message || (p?.name ?? ''), messageAr: messageAr || (p?.name ?? ''), relatedId: partnerId })
  } catch (err) { console.error('[partner-growth] notify failed', err) }
}

// ── leads ────────────────────────────────────────────────────────────────────
async function saveLeads(ctx: PortalCtx, kind: LeadKind, leads: Lead[], batch: string | null, groupId: string | null, campusId: string | null) {
  const partner = await prisma.partner.findUnique({ where: { id: ctx.partnerId }, select: { name: true } })
  let added = 0
  const twice: string[] = []
  for (const l of leads) {
    try {
      const row = await prisma.partnerLead.create({ data: { partnerId: ctx.partnerId, campusId, byUserId: ctx.userId, kind, batch, groupId, ...l } })
      added++
      // a CRM file for the family, so the team calls it the normal way (the same mobile is always the same file)
      try {
        const contactId = await touchContact({
          name: l.parentName ?? l.childName, phone: l.phone, campusId, source: 'PARTNER', campaign: partner?.name ?? null,
          children: [{ firstName: l.childName, ...(l.birthDate && { dob: l.birthDate }) }],
          event: { kind: 'NOTE', refType: 'PartnerLead', refId: row.id, note: `${partner?.name ?? 'Partner'}: ${kind}${l.className ? ` · ${l.className}` : ''}${l.note ? ` · ${l.note}` : ''}`.slice(0, 300) },
        })
        if (contactId) await prisma.partnerLead.update({ where: { id: row.id }, data: { crmContactId: contactId } })
      } catch (err) { console.error('[partner-growth] crm failed', err) }
    } catch { twice.push(l.childName) }
  }
  return { added, twice }
}

async function leadRoom(ctx: PortalCtx, want: number): Promise<boolean> {
  const since = new Date(Date.now() - 86_400_000)
  return (await prisma.partnerLead.count({ where: { partnerId: ctx.partnerId, createdAt: { gte: since } } })) + want <= DAILY_LEADS
}
async function ownGroup(ctx: Pick<PortalCtx, 'partnerId' | 'places'>, groupId: unknown) {
  if (typeof groupId !== 'string' || !groupId) return null
  return prisma.classSection.findFirst({ where: { id: groupId, status: 'ACTIVE', campus: { partnerId: ctx.partnerId }, ...placeWhere(ctx) }, select: { id: true, campusId: true } })
}

/** One child: registration, a trial session, or the body's waiting list. */
export async function addLead(ctx: PortalCtx, kind: unknown, raw: LeadInput & { groupId?: unknown }): Promise<Outcome<{ added: number }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  if (!(LEAD_KINDS as readonly unknown[]).includes(kind)) return bad('Choose what it is · اختار نوعه')
  const v = leadOf(raw, cairoToday())
  if ('message' in v) return bad(v.message)
  const g = await ownGroup(ctx, raw.groupId)
  if (raw.groupId && !g) return bad('Group not found · الجروب مش موجود', 'NOT_FOUND')
  if (!(await leadRoom(ctx, 1))) return bad('Too many today — try tomorrow or send us the list · كتير النهارده — جرّب بكرة أو ابعتلنا القايمة', 'CONFLICT')
  const place = g?.campusId ?? (await prisma.campus.findFirst({ where: { partnerId: ctx.partnerId, ...(ctx.places?.length && { id: { in: ctx.places } }) }, select: { id: true } }))?.id ?? null
  const r = await saveLeads(ctx, kind as LeadKind, [v.lead], null, g?.id ?? null, place)
  if (!r.added) return bad('This child is already on your list · الطفل ده متسجّل عندك قبل كده', 'CONFLICT')
  await tellStaff(ctx.partnerId, kind === 'TRIAL' ? 'A partner asked for a trial session' : kind === 'WAITING' ? 'A partner added a child to its waiting list' : 'A partner registered a child', kind === 'TRIAL' ? 'شريك طلب حصة تجريبية' : kind === 'WAITING' ? 'شريك ضاف طفل لقايمة الانتظار' : 'شريك سجّل طفل')
  return { ok: true, value: { added: 1 } }
}

/** A class list in Excel (schools / nurseries): `check` reads it and answers what would be added; without it the rows are saved. */
export async function uploadClassList(ctx: PortalCtx, base64: unknown, check: boolean): Promise<Outcome<{ good: number; added: number; twice: number; bad: { row: number; message: string }[] }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  if (!teaches(ctx.coops)) return bad('Not part of your portal · مش في بوابتك', 'FORBIDDEN')
  if (typeof base64 !== 'string' || base64.length < 100 || base64.length > 1_400_000) return bad('Choose an Excel file (.xlsx) up to 1 MB · اختار ملف Excel (.xlsx) لحد 1 ميجا')
  const buf = Buffer.from(base64, 'base64')
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) return bad('This is not an Excel file (.xlsx) · ده مش ملف Excel (.xlsx)')
  let rows: unknown[][] = []
  try {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]
    if (ws) ws.eachRow({ includeEmpty: false }, (row, n) => {
      if (n > 1000) return
      const cells: unknown[] = []
      row.eachCell({ includeEmpty: true }, (c, i) => {
        if (i > 20) return
        const v = c.value as unknown
        cells[i - 1] = v instanceof Date ? dayOf(v) : v && typeof v === 'object' ? (c.text ?? '') : v
      })
      rows.push(cells)
    })
  } catch { rows = [] }
  const read = readClassList(rows, cairoToday())
  if (read.problem) return bad(read.problem)
  if (check) return { ok: true, value: { good: read.good.length, added: 0, twice: 0, bad: read.bad } }
  if (!read.good.length) return bad('No row can be added — fix the file and send it again · مفيش صف ينفع يتضاف — صلّح الملف وابعته تاني')
  if (!(await leadRoom(ctx, read.good.length))) return bad('Too many today — try tomorrow · كتير النهارده — جرّب بكرة', 'CONFLICT')
  const place = (await prisma.campus.findFirst({ where: { partnerId: ctx.partnerId, ...(ctx.places?.length && { id: { in: ctx.places } }) }, select: { id: true } }))?.id ?? null
  const batch = `${cairoToday()}-${Date.now().toString(36)}`
  const r = await saveLeads(ctx, 'REGISTER', read.good, batch, null, place)
  if (r.added) await tellStaff(ctx.partnerId, `A partner sent a class list: ${r.added} children`, `شريك بعت قايمة فصل: ${arCount(r.added, AR_NOUN.child)}`)
  return { ok: true, value: { good: read.good.length, added: r.added, twice: r.twice.length, bad: read.bad } }
}

// ── «students you brought» ───────────────────────────────────────────────────
async function brought(partnerId: string, s: GrowthSettings) {
  const [linked, enrolled] = await Promise.all([
    prisma.student.findMany({ where: { guardians: { some: { partnerId } } }, select: { id: true } }),
    prisma.partnerLead.findMany({ where: { partnerId, status: 'ENROLLED', studentId: { not: null } }, select: { studentId: true } }),
  ])
  const ids = [...new Set([...linked.map((x) => x.id), ...enrolled.map((x) => x.studentId as string)])]
  if (!ids.length) return { students: 0, active: 0, counted: 0, incentive: 0 }
  const enrol = await prisma.studentEnrollment.findMany({ where: { studentId: { in: ids } }, select: { id: true, studentId: true, status: true } })
  const first = enrol.length ? await prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId'], where: { studentEnrollmentId: { in: enrol.map((e) => e.id) } }, _min: { attendanceDate: true } }) : []
  const studentOf = new Map(enrol.map((e) => [e.id, e.studentId]))
  const firstOf = new Map<string, string>()
  for (const f of first) {
    const st = studentOf.get(f.studentEnrollmentId), d = f._min.attendanceDate ? dayOf(f._min.attendanceDate) : null
    if (st && d && (!firstOf.has(st) || d < (firstOf.get(st) as string))) firstOf.set(st, d)
  }
  const activeSet = new Set(enrol.filter((e) => e.status === 'ACTIVE').map((e) => e.studentId))
  const today = cairoToday()
  const counted = ids.filter((id) => countsForIncentive(firstOf.get(id) ?? null, activeSet.has(id), today, s)).length
  return { students: ids.length, active: ids.filter((id) => activeSet.has(id)).length, counted, incentive: incentiveDue(counted, s) }
}

// ── notices from us ──────────────────────────────────────────────────────────
async function noticesFor(ctx: PortalCtx) {
  const rows = await prisma.partnerNotice.findMany({ where: { OR: [{ partnerId: ctx.partnerId }, { partnerId: null }] }, orderBy: { createdAt: 'desc' }, take: 20 })
  const mine = rows.filter((n) => !n.coop || (ctx.coops as string[]).includes(n.coop))
  const read = new Set((await prisma.partnerNoticeRead.findMany({ where: { userId: ctx.userId, noticeId: { in: mine.map((n) => n.id) } }, select: { noticeId: true } })).map((r) => r.noticeId))
  return mine.map((n) => ({ id: n.id, title: n.title, body: n.body, at: n.createdAt.toISOString(), read: ctx.preview || read.has(n.id) }))
}
export async function unreadNotices(ctx: PortalCtx): Promise<number> { return (await noticesFor(ctx)).filter((n) => !n.read).length }
export async function readNotice(ctx: PortalCtx, id: unknown): Promise<Outcome> {
  if (ctx.preview) return bad('A look only · معاينة بس', 'FORBIDDEN')
  const n = typeof id === 'string' ? await prisma.partnerNotice.findFirst({ where: { id, OR: [{ partnerId: ctx.partnerId }, { partnerId: null }] }, select: { id: true } }) : null
  if (!n) return bad('Not found · مش موجود', 'NOT_FOUND')
  try { await prisma.partnerNoticeRead.create({ data: { noticeId: n.id, userId: ctx.userId } }) } catch { /* read before */ }
  return { ok: true, value: null }
}

// ── requests / complaints to TechNova ────────────────────────────────────────
export async function sendAsk(ctx: PortalCtx, kind: unknown, text: unknown): Promise<Outcome<{ number: string | null }>> {
  if (!canAct(ctx)) return bad('Not allowed · مش مسموح', 'FORBIDDEN')
  const body = String(text ?? '').trim().slice(0, 2000)
  const problem = askProblem(kind, body)
  if (problem) return bad(problem)
  const since = new Date(Date.now() - 86_400_000)
  if ((await prisma.complaint.count({ where: { complainantId: ctx.userId, createdAt: { gte: since } } })) >= 10) return bad('Too many today · كتير النهارده', 'CONFLICT')
  const me = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { displayName: true } })
  const r = await createComplaint({ senderUserId: ctx.userId, senderName: `${me?.displayName ?? ''} — ${ctx.partnerName}`.slice(0, 180), senderRole: 'PARTNER', kind: kind as AskKind, topic: 'OTHER', body, source: 'PORTAL' })
  if (!r.ok) return bad(r.message)
  await tellStaff(ctx.partnerId, 'A partner sent a request', 'شريك بعت طلب', body.slice(0, 160), body.slice(0, 160))
  return { ok: true, value: { number: r.number ?? null } }
}
async function myAsks(ctx: PortalCtx) {
  // everyone of the body sees what the body asked (not only his own)
  const people = (await prisma.user.findMany({ where: { partnerId: ctx.partnerId, role: 'PARTNER' }, select: { id: true } })).map((u) => u.id)
  const rows = await prisma.complaint.findMany({ where: { complainantId: { in: people }, complainantRole: 'PARTNER' }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, number: true, kind: true, status: true, body: true, description: true, createdAt: true } })
  const replies = rows.length ? await prisma.complaintReply.findMany({ where: { complaintId: { in: rows.map((r) => r.id) }, internal: false, authorRole: { not: 'PARTNER' } }, orderBy: { createdAt: 'desc' }, select: { complaintId: true, body: true } }) : []
  return rows.map((r) => ({ id: r.id, number: r.number, kind: r.kind, state: r.status === 'PENDING' ? 'NEW' : r.status, text: r.body ?? r.description, answer: replies.find((x) => x.complaintId === r.id)?.body ?? null, at: r.createdAt.toISOString() }))
}

// ── the portal screen ────────────────────────────────────────────────────────
export async function portalGrowth(ctx: PortalCtx) {
  const s = await growthSettings()
  const only = await viewerGroups(ctx)
  const [leads, queues, groups, b, notices, asks] = await Promise.all([
    prisma.partnerLead.findMany({ where: { partnerId: ctx.partnerId, ...placeOrAllWhere(ctx) }, orderBy: { createdAt: 'desc' }, take: 300, select: { id: true, kind: true, childName: true, className: true, phone: true, status: true, createdAt: true, batch: true } }),
    // the children waiting for a group at the body's own places (the desk's queues)
    teaches(ctx.coops) ? import('@/lib/waiting/queues').then((m) => m.partnerQueues(ctx.partnerId)) : [],
    teaches(ctx.coops) ? prisma.classSection.findMany({ where: { status: 'ACTIVE', campus: { partnerId: ctx.partnerId }, ...placeWhere(ctx), ...(only && { id: { in: only } }) }, select: { id: true, className: true, sectionName: true }, orderBy: { className: 'asc' }, take: 100 }) : [],
    brought(ctx.partnerId, s), noticesFor(ctx), myAsks(ctx),
  ])
  const waiting = leads.filter((l) => l.kind === 'WAITING' && (l.status === 'NEW' || l.status === 'CONTACTED')).length
  return {
    leads: leads.map((l) => ({ id: l.id, kind: l.kind as LeadKind, child: l.childName, className: l.className, mobile: maskMobile(l.phone), state: l.status as LeadState, at: cairoToday(l.createdAt), fromList: !!l.batch })),
    counts: { all: leads.length, enrolled: leads.filter((l) => l.status === 'ENROLLED').length, waiting },
    queues,
    groups: groups.map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName ?? ''}`.trim() })),
    brought: { ...b, perStudent: s.incentivePerStudent, months: s.monthsToCount },
    waitingAsk: openGroupSuggested(waiting, s), waitingForGroup: s.waitingForGroup,
    notices, asks,
    can: { act: canAct(ctx), classList: teaches(ctx.coops) },
  }
}

// ── reports ──────────────────────────────────────────────────────────────────
async function opinion(placeIds: string[], from: Date, to: Date, only: string[] | null = null) {
  if (!placeIds.length) return { answers: 0, sessions: null as number | null, recommend: null as number | null }
  const rows = await prisma.parentSurvey.findMany({ where: { createdAt: { gte: from, lte: to }, classSectionId: { in: (await prisma.classSection.findMany({ where: { campusId: { in: placeIds }, ...(only && { id: { in: only } }) }, select: { id: true } })).map((g) => g.id) } }, select: { sessionsRating: true, recommend: true } })
  // fewer than 3 answers = no number (one family's opinion must not be readable)
  if (rows.length < 3) return { answers: rows.length, sessions: null, recommend: null }
  const rec = rows.filter((r) => r.recommend != null)
  return { answers: rows.length, sessions: Math.round((rows.reduce((n, r) => n + r.sessionsRating, 0) / rows.length) * 10) / 10, recommend: rec.length >= 3 ? Math.round((rec.reduce((n, r) => n + (r.recommend ?? 0), 0) / rec.length) * 10) / 10 : null }
}
const DAY_END = 86_399_999
const date = (d: string) => new Date(`${d}T00:00:00.000Z`)

/** The month's report for the body (and the same thing for staff): groups, sessions, attendance, the parents' opinion. Never money, never a family's data. */
export async function monthReport(partnerId: string, raw: unknown, only: string[] | null = null) {
  const ym = reportMonth(raw, cairoToday())
  if (!ym) return null
  const { from, to } = monthRange(ym)
  const rep = await partnerReport(partnerId, date(from), date(to), only)
  if (!rep) return null
  // S2422: a branch person / a class teacher counts only the places of his classes
  const places = only ? [...new Set((await prisma.classSection.findMany({ where: { id: { in: only }, campus: { partnerId } }, select: { campusId: true } })).map((g) => g.campusId))] : (await prisma.campus.findMany({ where: { partnerId }, select: { id: true } })).map((p) => p.id)
  const [certificates, op] = await Promise.all([
    places.length ? prisma.certificate.count({ where: { ...NOT_PAPER, issuedDate: { gte: date(from), lte: new Date(date(to).getTime() + DAY_END) }, student: { enrollments: { some: { classSection: { campusId: { in: places }, ...(only && { id: { in: only } }) } } } } } }).catch(() => 0) : 0,
    opinion(places, date(from), new Date(date(to).getTime() + DAY_END), only),
  ])
  return { ym, from, to, partner: rep.partner.name, totals: rep.totals, groups: rep.groups.map((g) => ({ name: g.name, place: g.place, level: g.level, students: g.students, sessionsHeld: g.sessionsHeld, sessionsCancelled: g.sessionsCancelled, attendancePct: g.attendancePct })), certificates, opinion: op,
    // S2488: what the children learned to do alone + their own faces (counts only, no names)
    children: await (await import('@/lib/session-marks/engine')).placeMarks({ campusIds: places, groupIds: only }, date(from), new Date(date(to).getTime() + DAY_END)) }
}

/** The term «impact» report: the last 4 months side by side + the totals. */
export async function impactReport(partnerId: string, raw: unknown, only: string[] | null = null) {
  const ym = reportMonth(raw, cairoToday())
  if (!ym) return null
  const months = monthsBack(ym, 4)
  const rows = []
  for (const m of months) { const r = await monthReport(partnerId, m, only); if (r) rows.push({ ym: m, students: r.totals.students, sessionsHeld: r.totals.sessionsHeld, attendancePct: r.totals.attendancePct, certificates: r.certificates }) }
  if (!rows.length) return null
  const places = (await prisma.campus.findMany({ where: { partnerId }, select: { id: true, name: true } }))
  const op = await opinion(places.map((p) => p.id), date(monthRange(months[0]).from), new Date(date(monthRange(ym).to).getTime() + DAY_END), only)
  const withPct = rows.filter((r) => r.attendancePct != null)
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true } })
  return {
    partner: p?.name ?? '', from: months[0], to: ym, months: rows,
    totals: { sessionsHeld: rows.reduce((n, r) => n + r.sessionsHeld, 0), students: Math.max(0, ...rows.map((r) => r.students)), certificates: rows.reduce((n, r) => n + r.certificates, 0), attendancePct: withPct.length ? Math.round(withPct.reduce((n, r) => n + (r.attendancePct ?? 0), 0) / withPct.length) : null },
    opinion: op,
    children: await (await import('@/lib/session-marks/engine')).placeMarks({ campusIds: places.map((x) => x.id), groupIds: only }, date(monthRange(months[0]).from), new Date(date(monthRange(ym).to).getTime() + DAY_END)),
    // S2424: how well we kept our word in these months
    commitment: await (await import('./commitment')).partnerCommitment(partnerId, monthRange(months[0]).from, monthRange(ym).to, only),
  }
}

// ── staff ────────────────────────────────────────────────────────────────────
export async function staffGrowth(partnerId: string) {
  const s = await growthSettings()
  const [leads, b, notices] = await Promise.all([
    prisma.partnerLead.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 400 }),
    brought(partnerId, s),
    prisma.partnerNotice.findMany({ where: { OR: [{ partnerId }, { partnerId: null }] }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ])
  const reads = notices.length ? await prisma.partnerNoticeRead.groupBy({ by: ['noticeId'], where: { noticeId: { in: notices.map((n) => n.id) }, userId: { in: (await prisma.user.findMany({ where: { partnerId, role: 'PARTNER' }, select: { id: true } })).map((u) => u.id) } }, _count: { _all: true } }) : []
  const waiting = leads.filter((l) => l.kind === 'WAITING' && (l.status === 'NEW' || l.status === 'CONTACTED')).length
  return {
    leads: leads.map((l) => ({ id: l.id, kind: l.kind as LeadKind, child: l.childName, birthDate: l.birthDate, className: l.className, parent: l.parentName, phone: l.phone, note: l.note, status: l.status as LeadState, at: cairoToday(l.createdAt), crmContactId: l.crmContactId, studentId: l.studentId, fromList: !!l.batch })),
    counts: { fresh: leads.filter((l) => l.status === 'NEW').length, enrolled: leads.filter((l) => l.status === 'ENROLLED').length, waiting },
    brought: b, settings: s, waitingAsk: openGroupSuggested(waiting, s),
    notices: notices.map((n) => ({ id: n.id, title: n.title, body: n.body, all: !n.partnerId, coop: n.coop, at: cairoToday(n.createdAt), readBy: reads.find((r) => r.noticeId === n.id)?._count._all ?? 0 })),
  }
}

/** Staff move a lead: called → enrolled (with the student's registration number) / did not continue. */
export async function setLead(userId: string, partnerId: string, id: string, status: unknown, registration: unknown): Promise<Outcome<{ status: string }>> {
  if (!(LEAD_STATES as readonly unknown[]).includes(status)) return bad('Unknown state · الحالة دي مش معروفة')
  const lead = await prisma.partnerLead.findFirst({ where: { id, partnerId }, select: { id: true } })
  if (!lead) return bad('Not found · مش موجود', 'NOT_FOUND')
  let studentId: string | null = null
  if (status === 'ENROLLED') {
    const reg = String(registration ?? '').trim()
    const st = reg ? await prisma.student.findFirst({ where: { registrationNumber: reg }, select: { id: true } }) : null
    if (!st) return bad('Write the student\'s registration number (TN/…) · اكتب رقم قيد الطالب (TN/…)')
    if (await prisma.partnerLead.count({ where: { studentId: st.id, id: { not: id } } })) return bad('This student is already counted for a partner · الطالب ده محسوب لشريك قبل كده', 'CONFLICT')
    studentId = st.id
  }
  await prisma.partnerLead.update({ where: { id }, data: { status: status as string, studentId, decidedById: userId, decidedAt: new Date() } })
  return { ok: true, value: { status: status as string } }
}

/** A notice from us: to one partner, or to every partner (optionally only one way of working). */
export async function sendNotice(userId: string, partnerId: string | null, raw: { title?: unknown; body?: unknown; coop?: unknown }): Promise<Outcome<{ id: string; told: number }>> {
  const title = String(raw.title ?? '').trim().slice(0, 160), body = String(raw.body ?? '').trim().slice(0, 4000)
  const problem = noticeProblem(title, body)
  if (problem) return bad(problem)
  const coop = !partnerId && typeof raw.coop === 'string' && ['HOSTING', 'PROGRAMME', 'LICENCE', 'REFERRAL', 'SPONSOR', 'EVENTS'].includes(raw.coop) ? raw.coop : null
  const n = await prisma.partnerNotice.create({ data: { partnerId, coop, title, body, createdById: userId }, select: { id: true } })
  let ids: string[] = []
  try {
    const partners = partnerId ? [partnerId] : (await prisma.partner.findMany({ where: { isActive: true }, select: { id: true, coops: true } })).filter((p) => !coop || (Array.isArray(p.coops) && (p.coops as unknown[]).includes(coop))).map((p) => p.id)
    ids = (await prisma.user.findMany({ where: { partnerId: { in: partners }, role: 'PARTNER', isActive: true }, select: { id: true } })).map((u) => u.id)
    await notifyUsers(ids, 'PARTNER_REQUEST', { title: `TechNova: ${title}`, titleAr: `TechNova: ${title}`, message: body.slice(0, 180), messageAr: body.slice(0, 180), relatedId: n.id })
  } catch (err) { console.error('[partner-growth] notice notify failed', err) }
  return { ok: true, value: { id: n.id, told: ids.length } }
}

/** Today's work: new children partners sent, and bodies whose waiting list is long enough for a new group. */
export async function growthCounts() {
  const s = await growthSettings()
  const [fresh, waiting] = await Promise.all([
    prisma.partnerLead.count({ where: { status: 'NEW' } }),
    prisma.partnerLead.groupBy({ by: ['partnerId'], where: { kind: 'WAITING', status: { in: ['NEW', 'CONTACTED'] } }, _count: { _all: true } }),
  ])
  return { leads: fresh, waitingGroups: waiting.filter((w) => openGroupSuggested(w._count._all, s)).length }
}
