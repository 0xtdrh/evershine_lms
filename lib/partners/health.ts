/**
 * Partners B4 — the management side (pure rules = ./health-rules.ts):
 *  - health of every partner (green / yellow / red with the reasons) and the one-page card;
 *  - what one partner brings in over the last months (rough: marked so when a cost is not known);
 *  - areas: who is where, exclusivity, empty areas;
 *  - instructors' transport allowance per place (one trip a day);
 *  - the orderly ending: what must be finished, then the close (accounts off, link off, partner closed);
 *  - the contract draft per way of working.
 */
import { prisma } from '@/lib/prisma'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { contractState, daysLeft } from '@/lib/partners/rules'
import { remaining } from '@/lib/partners/statement'
import { lateDays } from '@/lib/partner-portal/money-rules'
import { moneySettings } from '@/lib/partner-portal/money'
import { opsSettings } from '@/lib/partner-portal/ops'
import { growthSettings } from '@/lib/partner-portal/growth'
import { sleepStates } from '@/lib/partner-portal/staff'
import { cleanCoops } from '@/lib/partner-portal/rules'
import {
  areaMap, canClose, cleanAreas, cleanTransport, contractDraft, endingSteps, exclusivityProblem, healthOf, profitOf, transportDue,
  type AreaPartner, type CoopKey, type HealthFacts, type TransportMap,
} from './health-rules'

type Fail = { ok: false; code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'FORBIDDEN'; message: string }
export type Outcome<T = unknown> = { ok: true; value: T } | Fail
const bad = (message: string, code: Fail['code'] = 'INVALID'): Fail => ({ ok: false, code, message })
const DAY = 86_400_000
const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const r2 = (n: number) => Math.round(n * 100) / 100
const OPEN_STATEMENT = ['APPROVED', 'PARTIAL']
const toPay = (p: { direction: string; amount: unknown }) => ({ direction: p.direction as 'PARTNER_TO_TECHNOVA' | 'TECHNOVA_TO_PARTNER', amount: Number(p.amount) })

export async function transportMap(): Promise<TransportMap> { return cleanTransport(await getSetting<unknown>('partners.transport', null)) }
export async function areasList(): Promise<string[]> { return cleanAreas(await getSetting<unknown>('partners.areas', null)) }

// ── health ───────────────────────────────────────────────────────────────────
async function factsFor(ids: string[]) {
  const now = new Date(), today = cairoToday(), since = new Date(now.getTime() - 30 * DAY)
  const [partners, places, statements, requests, marks, sleep] = await Promise.all([
    prisma.partner.findMany({ where: { id: { in: ids } }, select: { id: true, newGroupsBlockedAt: true, contracts: { select: { startDate: true, endDate: true, alertDaysBefore: true } } } }),
    prisma.campus.findMany({ where: { partnerId: { in: ids } }, select: { id: true, partnerId: true } }),
    prisma.partnerStatement.findMany({ where: { partnerId: { in: ids }, status: { in: OPEN_STATEMENT } }, select: { partnerId: true, totalDue: true, approvedAt: true, payments: { select: { direction: true, amount: true } } } }),
    prisma.partnerRequest.findMany({ where: { partnerId: { in: ids }, status: 'OPEN' }, select: { partnerId: true, kind: true, createdAt: true } }),
    prisma.partnerSessionMark.groupBy({ by: ['partnerId'], where: { partnerId: { in: ids }, ok: false, day: { gte: dayOf(since) } }, _count: { _all: true } }),
    sleepStates(now),
  ])
  const placeIds = places.map((p) => p.id)
  const [groups, attendance] = await Promise.all([
    placeIds.length ? prisma.classSection.groupBy({ by: ['campusId'], where: { campusId: { in: placeIds }, status: 'ACTIVE', isActive: true }, _count: { _all: true } }) : [],
    placeIds.length ? prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: since }, studentEnrollment: { classSection: { campusId: { in: placeIds } } } }, select: { status: true, studentEnrollment: { select: { classSection: { select: { campusId: true } } } } }, take: 50_000 }) : [],
  ])
  const partnerOfPlace = new Map(places.map((p) => [p.id, p.partnerId as string]))
  const out = new Map<string, HealthFacts>()
  for (const p of partners) {
    const mine = places.filter((x) => x.partnerId === p.id).map((x) => x.id)
    const att = attendance.filter((a) => partnerOfPlace.get(a.studentEnrollment.classSection.campusId) === p.id)
    const present = att.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length
    const late = Math.max(0, ...statements.filter((s) => s.partnerId === p.id).map((s) => lateDays(s.approvedAt ? dayOf(s.approvedAt) : null, remaining(Number(s.totalDue), s.payments.map(toPay)), today)))
    const running = p.contracts.filter((c) => ['ACTIVE', 'ENDING_SOON', 'ENDED'].includes(contractState(c, now)) && c.endDate)
    const left = running.length ? Math.max(...running.map((c) => daysLeft(c.endDate, now) ?? 0)) : null
    const openEnded = p.contracts.some((c) => contractState(c, now) === 'OPEN_ENDED')
    out.set(p.id, {
      activeGroups: groups.filter((g) => mine.includes(g.campusId)).reduce((n, g) => n + g._count._all, 0),
      attendancePct: att.length ? Math.round((present / att.length) * 100) : null,
      lateDays: late,
      oldRequests: requests.filter((r) => r.partnerId === p.id && r.kind !== 'ISSUE' && now.getTime() - r.createdAt.getTime() > 2 * DAY).length,
      openIssues: requests.filter((r) => r.partnerId === p.id && r.kind === 'ISSUE').length,
      disputes: marks.find((m) => m.partnerId === p.id)?._count._all ?? 0,
      asleep: sleep.find((s) => s.id === p.id)?.asleep ?? false,
      contractDaysLeft: openEnded ? null : left,
      hasContract: p.contracts.length > 0,
      newGroupsBlocked: !!p.newGroupsBlockedAt,
    })
  }
  return out
}

/** Every active partner with its colour, worst first + the areas map. */
export async function partnersHealth() {
  const partners = await prisma.partner.findMany({ where: { isActive: true }, select: { id: true, name: true, kind: true, area: true, exclusiveArea: true, isActive: true }, orderBy: { name: 'asc' } })
  const facts = await factsFor(partners.map((p) => p.id))
  const rows = partners.map((p) => { const f = facts.get(p.id)!; const h = healthOf(f); return { id: p.id, name: p.name, kind: p.kind, area: p.area, score: h.score, colour: h.colour, reasons: h.reasons.slice(0, 3), activeGroups: f.activeGroups, attendancePct: f.attendancePct, contractDaysLeft: f.contractDaysLeft } })
  rows.sort((a, b) => a.score - b.score)
  const areas = await areasList()
  return {
    partners: rows,
    counts: { GREEN: rows.filter((r) => r.colour === 'GREEN').length, YELLOW: rows.filter((r) => r.colour === 'YELLOW').length, RED: rows.filter((r) => r.colour === 'RED').length },
    map: areaMap(partners.map((p): AreaPartner => ({ id: p.id, name: p.name, area: p.area, exclusive: p.exclusiveArea, kind: p.kind, active: p.isActive })), areas),
    areas,
  }
}

/** The one-page card of a partner: health, the key numbers, renewal, and (with the money right) what it brings in. */
export async function partnerCard(partnerId: string, withMoney: boolean) {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true, name: true, kind: true, isActive: true, area: true, exclusiveArea: true, coops: true, contactName: true, contactPhone: true, accountManagerId: true, contracts: { select: { id: true, title: true, startDate: true, endDate: true, alertDaysBefore: true } }, places: { select: { id: true, name: true } } } })
  if (!p) return null
  const f = (await factsFor([partnerId])).get(partnerId)!
  const now = new Date()
  const ending = p.contracts.filter((c) => c.endDate).map((c) => ({ id: c.id, title: c.title, endDate: dayOf(c.endDate as Date), daysLeft: daysLeft(c.endDate, now) ?? 0, state: contractState(c, now) })).filter((c) => c.daysLeft <= 60).sort((a, b) => a.daysLeft - b.daysLeft)
  const manager = p.accountManagerId ? await prisma.user.findUnique({ where: { id: p.accountManagerId }, select: { displayName: true } }) : null
  const students = p.places.length ? await prisma.studentEnrollment.count({ where: { status: 'ACTIVE', classSection: { campusId: { in: p.places.map((x) => x.id) }, status: 'ACTIVE' } } }) : 0
  const transport = await transportMap()
  return {
    partner: { id: p.id, name: p.name, kind: p.kind, active: p.isActive, area: p.area, exclusive: p.exclusiveArea, coops: cleanCoops(p.coops), contact: p.contactName, contactPhone: p.contactPhone, manager: manager?.displayName ?? null },
    health: healthOf(f), facts: f, students,
    renewal: ending[0] ?? null,
    places: p.places.map((x) => ({ id: x.id, name: x.name, transport: transport[x.id] ?? 0 })),
    profit: withMoney ? await profitability(partnerId, 3) : null,
    // S820: family money it collected and still holds
    held: withMoney ? await (await import('./held')).heldBalance(partnerId) : null,
    areas: await areasList(),
  }
}

/** Refunds approved since a date on invoices of groups at these places (Refund has no relation to the invoice). */
async function refundsAt(places: string[], since: Date): Promise<number> {
  const inv = await prisma.feeInvoice.findMany({ where: { refundedAmount: { gt: 0 }, classSection: { campusId: { in: places } } }, select: { id: true } })
  if (!inv.length) return 0
  const r = await prisma.refund.aggregate({ where: { status: 'APPROVED', approvedAt: { gte: since }, invoiceId: { in: inv.map((i) => i.id) } }, _sum: { amount: true } })
  return Number(r._sum.amount ?? 0)
}

// ── what the partner brings in ───────────────────────────────────────────────
export async function profitability(partnerId: string, months: number) {
  const since = new Date(Date.now() - months * 30 * DAY)
  const places = (await prisma.campus.findMany({ where: { partnerId }, select: { id: true } })).map((x) => x.id)
  if (!places.length) return { months, ...profitOf({ familyIncome: 0, fromPartner: 0, toPartner: 0, instructorCost: 0, sessionsWithoutRate: 0, transport: 0 }), parts: { familyIncome: 0, fromPartner: 0, toPartner: 0, instructorCost: 0, transport: 0 }, sessions: 0 }
  const [paid, refunds, pays, held, map] = await Promise.all([
    prisma.feePayment.aggregate({ where: { status: 'COMPLETED', paymentDate: { gte: since }, invoice: { classSection: { campusId: { in: places } } } }, _sum: { amount: true } }),
    refundsAt(places, since),
    prisma.partnerStatementPayment.findMany({ where: { paidAt: { gte: since }, statement: { partnerId } }, select: { direction: true, amount: true } }),
    prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: since }, studentEnrollment: { classSection: { campusId: { in: places } } } }, select: { attendanceDate: true, taughtByTeacherId: true, markedByTeacherId: true, studentEnrollment: { select: { classSectionId: true, classSection: { select: { campusId: true } } } } }, take: 50_000 }),
    transportMap(),
  ])
  // one session = one group on one day; its cost = that group's per-session rate (when the group pays per session)
  const sessions = new Map<string, { groupId: string; campusId: string; day: string; teacherId: string | null }>()
  for (const a of held) {
    const k = `${a.studentEnrollment.classSectionId}|${dayOf(a.attendanceDate)}`
    if (!sessions.has(k)) sessions.set(k, { groupId: a.studentEnrollment.classSectionId, campusId: a.studentEnrollment.classSection.campusId, day: dayOf(a.attendanceDate), teacherId: a.taughtByTeacherId ?? a.markedByTeacherId ?? null })
  }
  const { resolveGroupSessionRate } = await import('@/lib/groups/teacher-pay')
  const rateOf = new Map<string, number | null>()
  let instructorCost = 0, sessionsWithoutRate = 0
  for (const s of sessions.values()) {
    if (!s.teacherId) { sessionsWithoutRate++; continue }
    const k = `${s.groupId}|${s.teacherId}`
    if (!rateOf.has(k)) rateOf.set(k, await resolveGroupSessionRate(s.groupId, s.teacherId).catch(() => null))
    const rate = rateOf.get(k)
    if (rate == null) sessionsWithoutRate++; else instructorCost += rate
  }
  const trips = transportDue([...sessions.values()].filter((s) => s.teacherId).map((s) => ({ teacherId: s.teacherId as string, campusId: s.campusId, day: s.day })), map)
  const transport = r2([...trips.values()].reduce((n, t) => n + t.amount, 0))
  const parts = {
    familyIncome: r2(Number(paid._sum.amount ?? 0) - refunds),
    fromPartner: r2(pays.filter((x) => x.direction === 'PARTNER_TO_TECHNOVA').reduce((n, x) => n + Number(x.amount), 0)),
    toPartner: r2(pays.filter((x) => x.direction === 'TECHNOVA_TO_PARTNER').reduce((n, x) => n + Number(x.amount), 0)),
    instructorCost: r2(instructorCost), transport,
  }
  return { months, ...profitOf({ ...parts, sessionsWithoutRate }), parts, sessions: sessions.size }
}

// ── transport allowance ──────────────────────────────────────────────────────
export async function saveTransport(userId: string, partnerId: string, campusId: string, amount: unknown): Promise<Outcome<{ amount: number }>> {
  if (!(await prisma.campus.count({ where: { id: campusId, partnerId } }))) return bad('Place not found · المكان مش موجود', 'NOT_FOUND')
  const n = Math.round(Number(amount) * 100) / 100
  if (!Number.isFinite(n) || n < 0 || n > 5000) return bad('Write an amount between 0 and 5000 · اكتب مبلغ بين 0 و 5000')
  const map = await transportMap()
  if (n === 0) delete map[campusId]; else map[campusId] = n
  await setSetting('partners.transport', map, userId)
  return { ok: true, value: { amount: n } }
}
/** Who is owed what for a month (YYYY-MM): trips to partner places × the place's allowance. A report: paying it is a normal pay adjustment. */
/** `partnerId` = the places of that partner only (its card); without it, every partner place. */
export async function transportReport(ym: string, partnerId?: string | null) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return null
  const from = new Date(`${ym}-01T00:00:00.000Z`), to = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0, 23, 59, 59))
  const map = await transportMap()
  let places = Object.keys(map)
  if (partnerId && places.length) places = (await prisma.campus.findMany({ where: { partnerId, id: { in: places } }, select: { id: true } })).map((c) => c.id)
  if (!places.length) return { ym, rows: [], total: 0 }
  const held = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: from, lte: to }, studentEnrollment: { classSection: { campusId: { in: places } } } }, select: { attendanceDate: true, taughtByTeacherId: true, markedByTeacherId: true, studentEnrollment: { select: { classSection: { select: { campusId: true } } } } }, take: 50_000 })
  const due = transportDue(held.map((a) => ({ teacherId: a.taughtByTeacherId ?? a.markedByTeacherId ?? '', campusId: a.studentEnrollment.classSection.campusId, day: dayOf(a.attendanceDate) })).filter((v) => v.teacherId), map)
  const teachers = await prisma.teacher.findMany({ where: { id: { in: [...due.keys()] } }, select: { id: true, firstName: true, lastName: true, user: { select: { displayName: true } } } })
  // many instructors have no display name on the account: their own name then (the report showed an empty name, 14/12)
  const nameOf = (id: string) => { const x = teachers.find((t) => t.id === id); return x ? x.user?.displayName || `${x.firstName} ${x.lastName ?? ''}`.trim() : '' }
  const rows = [...due.entries()].map(([id, v]) => ({ teacherId: id, name: nameOf(id), trips: v.trips, amount: v.amount })).sort((a, b) => b.amount - a.amount)
  return { ym, rows, total: r2(rows.reduce((n, r) => n + r.amount, 0)) }
}

// ── areas ────────────────────────────────────────────────────────────────────
export async function saveArea(partnerId: string, area: unknown, exclusive: unknown): Promise<Outcome> {
  const me = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true, kind: true } })
  if (!me) return bad('Partner not found · الشريك مش موجود', 'NOT_FOUND')
  if (area != null && typeof area !== 'string') return bad('Write the area as text · اكتب المنطقة نص')
  const a = String(area ?? '').replace(/[<>]/g, '').trim().slice(0, 40) || null
  const ex = exclusive === true && !!a
  const others = await prisma.partner.findMany({ where: { id: { not: partnerId } }, select: { id: true, name: true, kind: true, area: true, exclusiveArea: true, isActive: true } })
  const problem = exclusivityProblem({ id: me.id, kind: me.kind, exclusive: ex }, a, others.map((o) => ({ id: o.id, name: o.name, kind: o.kind, area: o.area, exclusive: o.exclusiveArea, active: o.isActive })))
  if (problem) return bad(problem, 'CONFLICT')
  await prisma.partner.update({ where: { id: partnerId }, data: { area: a, exclusiveArea: ex } })
  return { ok: true, value: null }
}
export async function saveAreas(userId: string, raw: unknown): Promise<string[]> {
  const next = cleanAreas(raw)
  await setSetting('partners.areas', next, userId)
  return next
}

// ── the orderly ending ───────────────────────────────────────────────────────
/** S2511: sessions held at the partner's places after the latest statement that covers the place (a cancelled one billed nothing). A partner with no deal is never billed. */
async function unbilledSessions(partnerId: string, places: string[]): Promise<number> {
  if (!places.length) return 0
  const [deals, statements, groups] = await Promise.all([
    prisma.partnerDeal.findMany({ where: { partnerId, isActive: true }, select: { validFrom: true } }),
    prisma.partnerStatement.findMany({ where: { partnerId, status: { not: 'CANCELLED' } }, select: { campusId: true, periodTo: true } }),
    prisma.classSection.findMany({ where: { campusId: { in: places } }, select: { id: true, campusId: true } }),
  ])
  if (!deals.length || !groups.length) return 0
  const start = new Date(Math.min(...deals.map((d) => d.validFrom.getTime())))
  const billedTo = new Map(places.map((id) => [id, Math.max(start.getTime() - 86_400_000, ...statements.filter((s) => !s.campusId || s.campusId === id).map((s) => s.periodTo.getTime()))]))
  const placeOf = new Map(groups.map((g) => [g.id, g.campusId]))
  const held = await prisma.groupSessionLog.findMany({ where: { classSectionId: { in: groups.map((g) => g.id) }, status: 'HELD', sessionDate: { gte: start } }, select: { classSectionId: true, sessionDate: true } })
  return held.filter((h) => h.sessionDate.getTime() > billedTo.get(placeOf.get(h.classSectionId)!)!).length
}

export async function endingState(partnerId: string) {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true, isActive: true, places: { select: { id: true } } } })
  if (!p) return null
  const places = p.places.map((x) => x.id)
  const [groups, students, statements, requests, collections, accounts, leads, unbilled] = await Promise.all([
    places.length ? prisma.classSection.findMany({ where: { campusId: { in: places }, status: 'ACTIVE', isActive: true }, select: { id: true, className: true, sectionName: true } }) : [],
    places.length ? prisma.studentEnrollment.count({ where: { status: 'ACTIVE', classSection: { campusId: { in: places }, status: 'ACTIVE', isActive: true } } }) : 0,
    prisma.partnerStatement.count({ where: { partnerId, status: { in: ['DRAFT', ...OPEN_STATEMENT] } } }),
    prisma.partnerRequest.count({ where: { partnerId, status: 'OPEN' } }),
    prisma.partnerCollection.count({ where: { partnerId, status: 'PENDING' } }),
    prisma.user.count({ where: { partnerId, role: 'PARTNER', isActive: true } }),
    prisma.partnerLead.count({ where: { partnerId, status: { in: ['NEW', 'CONTACTED'] } } }),
    unbilledSessions(partnerId, places),
  ])
  const steps = endingSteps({ activeGroups: groups.length, activeStudents: students, openStatements: statements, openRequests: requests, pendingCollections: collections, accounts, waitingLeads: leads, unbilledSessions: unbilled })
  return { active: p.isActive, steps, canClose: p.isActive && canClose(steps), accounts, groups: groups.map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName ?? ''}`.trim() })) }
}
/** Close the partner: only when nothing blocking is open. Accounts are switched off and signed out, the join link stops, the partner is closed. Nothing is deleted. */
export async function closePartner(userId: string, partnerId: string, reason: unknown): Promise<Outcome<{ accountsClosed: number }>> {
  const st = await endingState(partnerId)
  if (!st) return bad('Partner not found · الشريك مش موجود', 'NOT_FOUND')
  if (!st.active) return bad('This partner is already closed · الشريك ده مقفول بالفعل', 'CONFLICT')
  const why = String(reason ?? '').trim().slice(0, 500)
  if (why.length < 5) return bad('Write why the cooperation ends · اكتب سبب إنهاء التعاون')
  if (!st.canClose) return bad('Finish the open steps first · خلّص الخطوات المفتوحة الأول', 'CONFLICT')
  const now = new Date()
  const closed = await prisma.$transaction(async (tx) => {
    const u = await tx.user.updateMany({ where: { partnerId, role: 'PARTNER', isActive: true }, data: { isActive: false, sessionsRevokedAt: now } })
    await tx.partner.update({ where: { id: partnerId }, data: { isActive: false, joinActive: false } })
    await tx.partnerActivity.create({ data: { partnerId, kind: 'NOTE', happenedAt: now, summary: `The cooperation ended: ${why}`.slice(0, 500), createdById: userId } })
    return u.count
  })
  return { ok: true, value: { accountsClosed: closed } }
}

// ── the contract draft ───────────────────────────────────────────────────────
export async function contractDraftFor(partnerId: string) {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, address: true, coops: true, contactName: true, places: { select: { name: true } }, contracts: { select: { startDate: true, endDate: true }, orderBy: { startDate: 'desc' }, take: 1 }, deals: { where: { isActive: true }, select: { title: true }, orderBy: { validFrom: 'desc' }, take: 1 } } })
  if (!p) return null
  const [money, ops, growth] = await Promise.all([moneySettings(), opsSettings(), growthSettings()])
  const c = p.contracts[0]
  const draft = contractDraft(cleanCoops(p.coops) as CoopKey[], {
    from: c ? dayOf(c.startDate) : '', to: c?.endDate ? dayOf(c.endDate) : '', places: p.places.map((x) => x.name).join('، '),
    deal: p.deals[0]?.title ?? '', objectDays: String(money.autoApproveDays), noticeHours: String(ops.noticeHours), cancelPerMonth: String(ops.cancelPerMonth),
    months: String(growth.monthsToCount), incentive: growth.incentivePerStudent ? String(growth.incentivePerStudent) : '',
  })
  return { partner: p.name, address: p.address, contact: p.contactName, today: cairoToday(), ...draft }
}

/** Today's work: partners in red, and contracts that end within 30 days with no newer contract. */
export async function healthCounts() {
  const h = await partnersHealth()
  return { red: h.counts.RED, renewals: h.partners.filter((p) => p.contractDaysLeft != null && p.contractDaysLeft >= 0 && p.contractDaysLeft <= 30).length }
}

/**
 * S958 (owner 15/12): the transport report of EVERY partner, for the staff salaries screen — each row says whether it was
 * turned into a pay bonus already (one bonus per instructor per month; the reason carries the mark TRANSPORT:<ym>).
 */
export async function transportForSalaries(ym: string, visibleTeacherIds?: Set<string>) {
  const r = await transportReport(ym)
  if (!r) return null
  const rows = visibleTeacherIds ? r.rows.filter((x) => visibleTeacherIds.has(x.teacherId)) : r.rows
  const done = await prisma.teacherPayAdjustment.findMany({ where: { teacherId: { in: rows.map((x) => x.teacherId) }, reason: { contains: `TRANSPORT:${ym}` } }, select: { teacherId: true, amount: true } })
  return {
    ym,
    rows: rows.map((x) => ({ ...x, bonus: done.find((d) => d.teacherId === x.teacherId) ? Number(done.find((d) => d.teacherId === x.teacherId)!.amount) : null })),
    total: r2(rows.reduce((n, x) => n + x.amount, 0)),
  }
}

/** S958: «turn it into a bonus» = a general pay adjustment for that month's trips (never twice for the same month). */
export async function transportToBonus(ym: string, teacherId: string, userId: string): Promise<Outcome<{ amount: number }>> {
  const r = await transportReport(ym)
  const row = r?.rows.find((x) => x.teacherId === teacherId)
  if (!row || row.amount <= 0) return bad('No trips for this instructor in this month · مفيش مشاوير للمدرب ده في الشهر ده', 'NOT_FOUND')
  // a double press at the same moment: the instructor's row is locked, so the second one sees the first bonus
  const made = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Teacher WHERE id = ${teacherId} FOR UPDATE`
    if (await tx.teacherPayAdjustment.count({ where: { teacherId, reason: { contains: `TRANSPORT:${ym}` } } })) return false
    await tx.teacherPayAdjustment.create({ data: { teacherId, classSectionId: null, amount: row.amount, reason: `مواصلات أماكن الشركاء ${ym} — ${arCount(row.trips, AR_NOUN.trip)} · Partner transport (TRANSPORT:${ym})`, createdBy: userId } })
    return true
  })
  if (!made) return bad('Already turned into a bonus for this month · اتحوّلت مكافأة للشهر ده قبل كده', 'CONFLICT')
  return { ok: true, value: { amount: row.amount } }
}
