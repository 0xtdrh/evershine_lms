/**
 * Partners part 1 — database side of the deals: save / list, gather the facts of a period from the system and calculate
 * (preview now; statements in batch B). Server-only. Pure maths in ./deal.ts.
 */

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { bodyTeachersOf, coveredSessionsOf } from './body-teacher-engine'
import { cancelRuleOf, cleanCancelRule, computeDeal, dealProblem, mergeOneToOne, periodMonths, pickDeal, termsCovered, type Deal, type DealComponent, type DealExtra, type DealFacts, type DealTerm } from './deal'
import { cairoDateTimeToUtc } from '@/lib/dates/cairo'

type Outcome<T = unknown> = { ok: true; value: T } | { ok: false; code: 'NOT_FOUND' | 'INVALID'; message: string }
const fail = (code: 'NOT_FOUND' | 'INVALID', message: string): Outcome<never> => ({ ok: false, code, message })
const r2 = (n: number) => Math.round(n * 100) / 100
const day = (d: Date) => d.toISOString().slice(0, 10)

export interface DealInput {
  /** a02 M3: own pieces for One-to-One; empty = counted with the groups */
  oneToOneComponents?: DealComponent[] | null
  title: string; campusId?: string | null; contractId?: string | null; collector: Deal['collector']; components: DealComponent[]; extras?: DealExtra[] | null
  countPartnerCancelled?: boolean; cancellation?: unknown; period?: Deal['period']; terms?: DealTerm[] | null; programmeId?: string | null; absenceOptions?: string[] | null; validFrom: string; validTo?: string | null; notes?: string | null; isActive?: boolean
}

export async function listDeals(partnerId: string) {
  return prisma.partnerDeal.findMany({ where: { partnerId }, orderBy: [{ isActive: 'desc' }, { validFrom: 'desc' }] })
}

export async function saveDeal(userId: string, partnerId: string, id: string | null, input: DealInput): Promise<Outcome<{ id: string }>> {
  const partner = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true, places: { select: { id: true } }, contracts: { select: { id: true } } } })
  if (!partner) return fail('NOT_FOUND', 'Partner not found')
  if (input.campusId && !partner.places.some((p) => p.id === input.campusId)) return fail('INVALID', 'This place is not one of the partner places')
  if (input.contractId && !partner.contracts.some((c) => c.id === input.contractId)) return fail('INVALID', 'This contract is not one of the partner contracts')
  // schools part هـ: a deal may belong to ONE programme of this partner (its groups in every place)
  if (input.programmeId && !(await prisma.partnerProgramme.findFirst({ where: { id: input.programmeId, partnerId }, select: { id: true } }))) return fail('INVALID', 'This programme is not one of the partner programmes · البرنامج ده مش تبع الجهة')
  const deal: Deal = { collector: input.collector, components: input.components, extras: input.extras ?? [], countPartnerCancelled: input.countPartnerCancelled ?? true, cancellation: cleanCancelRule(input.cancellation), period: input.period ?? 'MONTH', terms: input.period === 'TERM' ? (input.terms ?? []).map((t) => ({ name: t.name.trim(), from: t.from, to: t.to })) : [] }
  const problem = dealProblem(deal)
  if (problem) return fail('INVALID', problem)
  const validFrom = new Date(input.validFrom)
  const validTo = input.validTo ? new Date(input.validTo) : null
  if (Number.isNaN(validFrom.getTime()) || (validTo && (Number.isNaN(validTo.getTime()) || validTo < validFrom))) return fail('INVALID', 'Check the dates of the deal')
  const data = {
    title: input.title.trim(), campusId: input.programmeId ? null : input.campusId || null, programmeId: input.programmeId || null, contractId: input.contractId || null, collector: deal.collector,
    oneToOneComponents: (input.oneToOneComponents?.length ? input.oneToOneComponents : Prisma.DbNull) as unknown as Prisma.InputJsonValue, components: deal.components as unknown as Prisma.InputJsonValue, extras: (deal.extras ?? []) as unknown as Prisma.InputJsonValue,
    countPartnerCancelled: deal.cancellation ? deal.cancellation.partner !== 'FREE' : deal.countPartnerCancelled, cancellation: (deal.cancellation ?? Prisma.DbNull) as unknown as Prisma.InputJsonValue, period: deal.period, terms: (deal.terms?.length ? deal.terms : Prisma.DbNull) as unknown as Prisma.InputJsonValue,
    absenceOptions: (input.absenceOptions?.length ? [...new Set(input.absenceOptions)] : Prisma.DbNull) as unknown as Prisma.InputJsonValue, validFrom, validTo, notes: input.notes?.trim() || null,
    ...(input.isActive !== undefined && { isActive: input.isActive }),
  }
  const row = id
    ? await prisma.partnerDeal.update({ where: { id, partnerId }, data })
    : await prisma.partnerDeal.create({ data: { ...data, partnerId, createdById: userId } })
  try {
    await prisma.auditLog.create({ data: { userId, action: id ? 'UPDATE' : 'CREATE', entityType: 'PartnerDeal', entityId: row.id, changes: data as unknown as Prisma.InputJsonValue } })
  } catch (err) {
    console.error('[PARTNER_DEAL_AUDIT]', err)
  }
  return { ok: true, value: { id: row.id } }
}

/**
 * S2415: partner cancellations told less than `lateHours` before the session (its start = the group's time that weekday, Cairo),
 * sessions WE cancelled (session log CANCELLED_TECHNOVA + the calendar's cancelled sessions, one per group-day) and make-up
 * sessions held (an extra session with attendance or a HELD log).
 */
async function cancelFacts(groups: { id: string; scheduleSlots: unknown }[], logs: { classSectionId: string; sessionDate: Date; status: string; createdAt: Date }[], from: Date, end: Date, lateHours: number) {
  const ids = groups.map((g) => g.id)
  if (!ids.length) return { partnerLateCancels: 0, sessionsCancelledByUs: 0, makeupsHeld: 0 }
  const slots = new Map(groups.map((g) => [g.id, (Array.isArray(g.scheduleSlots) ? g.scheduleSlots : []) as { dayOfWeek?: number; time?: string }[]]))
  const startOf = (groupId: string, d: Date) => {
    const t = slots.get(groupId)?.find((x) => x.dayOfWeek === d.getUTCDay())?.time
    return cairoDateTimeToUtc(day(d), /^\d{2}:\d{2}$/.test(t ?? '') ? t! : '00:00')
  }
  const partnerLateCancels = logs.filter((l) => l.status === 'CANCELLED_PARTNER' && startOf(l.classSectionId, l.sessionDate).getTime() - l.createdAt.getTime() < lateHours * 3_600_000).length
  const [calendar, extras] = await Promise.all([
    prisma.cancelledSession.findMany({ where: { classSectionId: { in: ids }, date: { gte: from, lte: end } }, select: { classSectionId: true, date: true } }),
    prisma.extraSession.findMany({ where: { classSectionId: { in: ids }, date: { gte: from, lte: end } }, select: { classSectionId: true, date: true } }),
  ])
  const ours = new Set([...logs.filter((l) => l.status === 'CANCELLED_TECHNOVA').map((l) => `${l.classSectionId}|${day(l.sessionDate)}`), ...calendar.map((c) => `${c.classSectionId}|${day(c.date)}`)])
  let makeupsHeld = 0
  if (extras.length) {
    const heldLogs = new Set(logs.filter((l) => l.status === 'HELD').map((l) => `${l.classSectionId}|${day(l.sessionDate)}`))
    const att = await prisma.enrollmentAttendanceRecord.findMany({ where: { OR: extras.map((e) => ({ attendanceDate: e.date, studentEnrollment: { classSectionId: e.classSectionId } })) }, select: { attendanceDate: true, studentEnrollment: { select: { classSectionId: true } } }, distinct: ['studentEnrollmentId', 'attendanceDate'] })
    const attended = new Set(att.map((a) => `${a.studentEnrollment.classSectionId}|${day(a.attendanceDate)}`))
    makeupsHeld = extras.filter((e) => { const k = `${e.classSectionId}|${day(e.date)}`; return attended.has(k) || heldLogs.has(k) }).length
  }
  return { partnerLateCancels, sessionsCancelledByUs: ours.size, makeupsHeld }
}

/** The facts of a period for some places, read from what the system already holds. */
/** schools part هـ: a programme deal counts only its programme's groups; the place deal leaves out programmes that have their own. */
export interface ProgScope { only?: string; skip?: string[] }
const progWhere = (p?: ProgScope): Prisma.ClassSectionWhereInput =>
  p?.only ? { programmeId: p.only } : p?.skip?.length ? { OR: [{ programmeId: null }, { programmeId: { notIn: p.skip } }] } : {}

export async function dealFacts(campusIds: string[], from: Date, to: Date, kind?: 'GROUP' | 'ONE_TO_ONE', prog?: ProgScope, lateHours = 24): Promise<DealFacts & { groupIds: string[] }> {
  const end = new Date(to.getTime() + 86_399_999)
  const groups = await prisma.classSection.findMany({ where: { campusId: { in: campusIds }, ...(kind && { kind }), ...progWhere(prog) }, select: { id: true, unnamedHeadcount: true, scheduleSlots: true } })
  const groupIds = groups.map((g) => g.id)
  const empty = { collected: 0, refunds: 0, discounts: 0, sessionsHeld: 0, sessionsCancelledByPartner: 0, students: 0, groups: 0, months: periodMonths(from, to), groupIds }
  if (!groupIds.length && !campusIds.length) return empty
  // invoices with no group (extra fees) stay with the normal groups
  // events batch 4: an event's money goes by the event's own agreement with the partner, never by the deal of the place too
  const noEvents: Prisma.FeeInvoiceWhereInput = { OR: [{ notes: null }, { NOT: { notes: { startsWith: 'EVENT:' } } }] }
  const invoiceScope: Prisma.FeeInvoiceWhereInput = kind === 'ONE_TO_ONE' || prog?.only ? { classSectionId: { in: groupIds } } : { OR: [{ classSectionId: { in: groupIds } }, { classSectionId: null, student: { campusId: { in: campusIds } }, ...noEvents }] }
  const [paid, invoiceIds, attendance, logs] = await Promise.all([
    prisma.feePayment.aggregate({ where: { status: 'COMPLETED', paymentDate: { gte: from, lte: end }, invoice: invoiceScope }, _sum: { amount: true } }),
    prisma.feeInvoice.findMany({ where: invoiceScope, select: { id: true } }).then((r) => r.map((x) => x.id)),
    groupIds.length
      ? prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: from, lte: end }, studentEnrollment: { classSectionId: { in: groupIds } } }, select: { attendanceDate: true, taughtByTeacherId: true, studentEnrollment: { select: { classSectionId: true, studentId: true } } } })
      : Promise.resolve([]),
    groupIds.length ? prisma.groupSessionLog.findMany({ where: { classSectionId: { in: groupIds }, sessionDate: { gte: from, lte: end } } }) : Promise.resolve([]),
  ])
  const [refunds, discounts] = invoiceIds.length
    ? await Promise.all([
        prisma.refund.aggregate({ where: { status: 'APPROVED', approvedAt: { gte: from, lte: end }, invoiceId: { in: invoiceIds } }, _sum: { amount: true } }),
        prisma.invoiceDiscount.aggregate({ where: { createdAt: { gte: from, lte: end }, invoiceId: { in: invoiceIds } }, _sum: { amount: true } }),
      ])
    : [{ _sum: { amount: null } }, { _sum: { amount: null } }]
  const held = new Set<string>()
  for (const a of attendance) held.add(`${a.studentEnrollment.classSectionId}|${day(a.attendanceDate)}`)
  for (const l of logs.filter((x) => x.status === 'HELD')) held.add(`${l.classSectionId}|${day(l.sessionDate)}`)
  const groupsWithSessions = new Set([...held].map((k) => k.split('|')[0]))
  const attendedStudents = new Set(attendance.map((a) => a.studentEnrollment.studentId))
  const active = groupIds.length
    ? await prisma.studentEnrollment.findMany({ where: { classSectionId: { in: [...groupsWithSessions] }, status: 'ACTIVE', createdAt: { lte: end } }, select: { studentId: true } })
    : []
  for (const e of active) attendedStudents.add(e.studentId)
  // 16/12: of the money paid, what TechNova itself holds — from the wallet, or placed in an account that is not the partner's
  let technovaHeld = 0
  const pays = await prisma.feePayment.findMany({ where: { status: 'COMPLETED', paymentDate: { gte: from, lte: end }, invoice: invoiceScope }, select: { id: true, amount: true, source: true } })
  if (pays.length) {
    const [moves, partnerPlaces] = await Promise.all([
      prisma.moneyMovement.findMany({ where: { feePaymentId: { in: pays.map((p) => p.id) } }, select: { feePaymentId: true, account: { select: { kind: true, campusId: true } } } }),
      prisma.campus.findMany({ where: { kind: 'PARTNER' }, select: { id: true } }).then((r) => new Set(r.map((c) => c.id))),
    ])
    const ours = new Set(moves.filter((m) => m.account && m.account.kind !== 'PARTNER' && !(m.account.campusId && partnerPlaces.has(m.account.campusId))).map((m) => m.feePaymentId))
    technovaHeld = r2(pays.filter((p) => p.source === 'WALLET' || ours.has(p.id)).reduce((s, p) => s + Number(p.amount), 0))
  }
  const unnamedChildren = groups.filter((g) => g.unnamedHeadcount !== null && groupsWithSessions.has(g.id)).reduce((n, g) => n + (g.unnamedHeadcount ?? 0), 0)
  return {
    collected: r2(Number(paid._sum.amount ?? 0)),
    refunds: r2(Number(refunds._sum.amount ?? 0)),
    discounts: r2(Number(discounts._sum.amount ?? 0)),
    sessionsHeld: held.size,
    sessionsCancelledByPartner: logs.filter((x) => x.status === 'CANCELLED_PARTNER').length,
    // S2415: the cancellation rule of the deal — late partner cancellations, ours, and the make-ups held
    ...(await cancelFacts(groups, logs, from, end, lateHours)),
    students: attendedStudents.size + unnamedChildren,
    groups: groupsWithSessions.size,
    months: periodMonths(from, to),
    technovaHeld,
    // schools part و: the body's own instructors who taught (licence «per instructor»)
    teachers: await bodyTeachersOf([...groupsWithSessions]),
    // S1117: sessions our instructor covered for the body's own teacher (charged to the body when the deal prices them)
    coverSessions: await coveredSessionsOf(attendance.map((a) => ({ groupId: a.studentEnrollment.classSectionId, day: day(a.attendanceDate), by: a.taughtByTeacherId }))),
    groupIds,
  }
}

const asDeal = (d: { collector: string; components: unknown; extras: unknown; countPartnerCancelled: boolean; cancellation?: unknown; period: string; terms?: unknown }): Deal => ({
  collector: d.collector as Deal['collector'], components: (d.components ?? []) as DealComponent[], extras: (d.extras ?? []) as DealExtra[],
  countPartnerCancelled: d.countPartnerCancelled, cancellation: cleanCancelRule(d.cancellation), period: d.period === 'TERM' ? 'TERM' : 'MONTH', terms: Array.isArray(d.terms) ? (d.terms as DealTerm[]) : [],
})

/** schools part د: a term deal counts the terms the period covers (no terms written = 1). */
const withTerms = <T extends DealFacts>(deal: Deal, facts: T, from: Date, to: Date): T =>
  deal.period === 'TERM' && deal.terms?.length ? { ...facts, terms: termsCovered(deal.terms, day(from), day(to)) } : facts

/** Live calculation for one deal over a period (nothing is saved). */
/**
 * a02 M3: facts + result of a deal. With its own One-to-One pieces, One-to-One is left out of the normal pieces and priced by its own;
 * facts stay the sum for display.
 */
export async function dealOutcome(d: Parameters<typeof asDeal>[0] & { oneToOneComponents?: unknown; programmeId?: string | null; partnerId?: string }, campusIds: string[], from: Date, to: Date) {
  // schools part هـ: a programme deal = its groups only; a place deal = without the programmes that have their own deal
  const prog: ProgScope = d.programmeId ? { only: d.programmeId } : d.partnerId ? { skip: await programmesWithDeals(d.partnerId, from, to) } : {}
  const own = Array.isArray(d.oneToOneComponents) && d.oneToOneComponents.length ? (d.oneToOneComponents as DealComponent[]) : null
  const late = cancelRuleOf(asDeal(d)).lateHours
  if (!own) {
    const facts = withTerms(asDeal(d), await dealFacts(campusIds, from, to, undefined, prog, late), from, to)
    return { facts, result: computeDeal(asDeal(d), facts) }
  }
  const [main0, one0] = await Promise.all([dealFacts(campusIds, from, to, 'GROUP', prog, late), dealFacts(campusIds, from, to, 'ONE_TO_ONE', prog, late)])
  const main = withTerms(asDeal(d), main0, from, to), one = withTerms(asDeal(d), one0, from, to)
  const result = mergeOneToOne(computeDeal(asDeal(d), main), computeDeal({ ...asDeal(d), components: own, extras: [] }, one))
  const facts = {
    ...main, collected: r2(main.collected + one.collected), technovaHeld: r2((main.technovaHeld ?? 0) + (one.technovaHeld ?? 0)), refunds: r2(main.refunds + one.refunds), discounts: r2(main.discounts + one.discounts), sessionsHeld: main.sessionsHeld + one.sessionsHeld, sessionsCancelledByUs: (main.sessionsCancelledByUs ?? 0) + (one.sessionsCancelledByUs ?? 0), makeupsHeld: (main.makeupsHeld ?? 0) + (one.makeupsHeld ?? 0), partnerLateCancels: (main.partnerLateCancels ?? 0) + (one.partnerLateCancels ?? 0),
    students: main.students + one.students, groups: main.groups + one.groups, teachers: (main.teachers ?? 0) + (one.teachers ?? 0), coverSessions: (main.coverSessions ?? 0) + (one.coverSessions ?? 0), groupIds: [...main.groupIds, ...one.groupIds],
  }
  return { facts, result }
}

export async function previewDeal(dealId: string, from: Date, to: Date) {
  const d = await prisma.partnerDeal.findUnique({ where: { id: dealId }, include: { partner: { select: { places: { select: { id: true } } } } } })
  if (!d) return null
  const campusIds = d.campusId ? [d.campusId] : d.partner.places.map((p) => p.id)
  const { facts, result } = await dealOutcome(d, campusIds, from, to)
  return { deal: { id: d.id, title: d.title, collector: d.collector }, from: day(from), to: day(to), facts, result }
}

/** The deal that applies to a place for a period (place-specific first). Programme deals are separate (programmeDeals). */
export async function dealFor(partnerId: string, campusId: string, from: Date, to: Date) {
  return pickDeal(await prisma.partnerDeal.findMany({ where: { partnerId, programmeId: null } }), campusId, from, to)
}

/** schools part هـ: the running deal of each programme of the partner in the period (newest first wins). */
export async function programmeDeals(partnerId: string, from: Date, to: Date) {
  const rows = await prisma.partnerDeal.findMany({ where: { partnerId, isActive: true, programmeId: { not: null }, validFrom: { lte: to }, OR: [{ validTo: null }, { validTo: { gte: from } }] }, orderBy: { validFrom: 'desc' } })
  const seen = new Set<string>()
  return rows.filter((d) => !seen.has(d.programmeId!) && !!seen.add(d.programmeId!))
}
async function programmesWithDeals(partnerId: string, from: Date, to: Date) {
  return (await programmeDeals(partnerId, from, to)).map((d) => d.programmeId!)
}

/**
 * schools part هـ: everything a partner's places owe in a period — the place deal (if any) on the groups without a programme deal,
 * plus each programme deal on its own groups — added up; programme lines are named «<programme> — …». null = no deal at all.
 */
export async function scopeOutcome(partnerId: string, main: (Parameters<typeof dealOutcome>[0] & { id: string; collector: string }) | null, campusIds: string[], from: Date, to: Date) {
  const progs = await programmeDeals(partnerId, from, to)
  const names = progs.length ? new Map((await prisma.partnerProgramme.findMany({ where: { id: { in: progs.map((d) => d.programmeId!) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name])) : new Map<string, string>()
  const parts: { deal: { id: string; collector: string; title?: string }; programme: string | null; facts: Awaited<ReturnType<typeof dealOutcome>>['facts']; result: ReturnType<typeof computeDeal> }[] = []
  if (main) parts.push({ deal: main, programme: null, ...(await dealOutcome({ ...main, partnerId }, campusIds, from, to)) })
  for (const d of progs) {
    const o = await dealOutcome(d, campusIds, from, to)
    if (o.facts.groupIds.length) parts.push({ deal: d, programme: names.get(d.programmeId!) ?? '?', ...o })
  }
  if (!parts.length) return null
  return { parts, ...mergeParts(parts) }
}

function mergeParts(parts: { programme: string | null; facts: DealFacts & { groupIds: string[] }; result: ReturnType<typeof computeDeal> }[]) {
  if (parts.length === 1 && !parts[0].programme) return { facts: parts[0].facts, result: parts[0].result }
  const sum = (k: keyof DealFacts) => r2(parts.reduce((s, p) => s + Number(p.facts[k] ?? 0), 0))
  const facts = {
    ...parts[0].facts,
    collected: sum('collected'), refunds: sum('refunds'), discounts: sum('discounts'), technovaHeld: sum('technovaHeld'),
    sessionsHeld: sum('sessionsHeld'), sessionsCancelledByPartner: sum('sessionsCancelledByPartner'), partnerLateCancels: sum('partnerLateCancels'), sessionsCancelledByUs: sum('sessionsCancelledByUs'), makeupsHeld: sum('makeupsHeld'), students: sum('students'), groups: sum('groups'), teachers: sum('teachers'), coverSessions: sum('coverSessions'),
    groupIds: parts.flatMap((p) => p.facts.groupIds),
  }
  const result = {
    lines: parts.flatMap((p) => p.result.lines.map((l) => (p.programme ? { ...l, label: `${p.programme} — ${l.label}`, labelAr: `${p.programme} — ${l.labelAr}` } : l))),
    shareTotal: r2(parts.reduce((s, p) => s + p.result.shareTotal, 0)),
    balanceForTechNova: r2(parts.reduce((s, p) => s + p.result.balanceForTechNova, 0)),
    sessionsCounted: parts.reduce((s, p) => s + p.result.sessionsCounted, 0),
    base: { net: r2(parts.reduce((s, p) => s + p.result.base.net, 0)), gross: r2(parts.reduce((s, p) => s + p.result.base.gross, 0)) },
  }
  return { facts, result }
}

export { asDeal }
