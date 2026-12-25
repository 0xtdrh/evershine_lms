/**
 * Partners part 1-B — statements in the database: make a draft from the deal + the system's numbers, recalculate, manual
 * lines, approve (numbers frozen, earlier open rests carried in), payments both ways. Server-only.
 * Maths: ./deal.ts (deal) and ./statement.ts (balance, payments, status).
 */

import { takeNumber } from '@/lib/ids/counter'
import { withNamedLock } from '@/lib/db/named-lock'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { shortDay } from '@/lib/dates/session-day'
import { nextInSequence } from '@/lib/ids/sequence'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { scopeOutcome } from './deal-engine'
import { dealAdjustment } from './deal'
import { overlaps, paymentProblem, periodBalance, remaining, statusAfterPayments, type ManualLine, type StatementPayment } from './statement'

type Outcome<T = unknown> = { ok: true; value: T } | { ok: false; code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT'; message: string }
const fail = (code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT', message: string): Outcome<never> => ({ ok: false, code, message })
const r2 = (n: number) => Math.round(n * 100) / 100
const OPEN = ['APPROVED', 'PARTIAL']

async function audit(userId: string, action: string, id: string, changes?: unknown) {
  try {
    await prisma.auditLog.create({ data: { userId, action, entityType: 'PartnerStatement', entityId: id, changes: (changes ?? undefined) as Prisma.InputJsonValue | undefined } })
  } catch (err) {
    console.error('[PARTNER_STATEMENT_AUDIT]', err)
  }
}

async function nextNumber() {
  const prefix = `TN-PST-${new Date().getFullYear()}-`
  const rows = await prisma.partnerStatement.findMany({ where: { number: { startsWith: prefix } }, select: { number: true } })
  return nextInSequence(rows.map((r) => r.number), prefix, 5)
}

/**
 * Places a statement covers: one place, or every place of the partner — EXCEPT (16/12) the places that have their own deal
 * in the period: those get their own statement, so the all-places one must not bill them a second time.
 */
async function scopePlaces(partnerId: string, campusId: string | null, from: Date, to: Date) {
  if (campusId) return [campusId]
  const [places, own] = await Promise.all([
    prisma.campus.findMany({ where: { partnerId }, select: { id: true } }),
    prisma.partnerDeal.findMany({ where: { partnerId, isActive: true, programmeId: null, campusId: { not: null }, validFrom: { lte: to }, OR: [{ validTo: null }, { validTo: { gte: from } }] }, select: { campusId: true } }),
  ])
  const withOwn = new Set(own.map((d) => d.campusId))
  return places.map((c) => c.id).filter((id) => !withOwn.has(id))
}

/** The deal for the statement: for one place the place deal (else the all-places deal); for all places the all-places deal. */
async function findDeal(partnerId: string, campusId: string | null, from: Date, to: Date) {
  const deals = await prisma.partnerDeal.findMany({ where: { partnerId, isActive: true, programmeId: null /* schools part هـ: programme deals are added in scopeOutcome */, validFrom: { lte: to }, OR: [{ validTo: null }, { validTo: { gte: from } }] }, orderBy: { validFrom: 'desc' } })
  return (campusId ? deals.find((d) => d.campusId === campusId) : null) ?? deals.find((d) => d.campusId === null) ?? null
}

/** The rest of earlier open statements of the same scope (to carry into a new one). */
async function openRests(partnerId: string, campusId: string | null, before: Date) {
  const rows = await prisma.partnerStatement.findMany({ where: { partnerId, campusId, status: { in: OPEN }, carriedToId: null, periodTo: { lt: before } }, include: { payments: true } })
  return rows.map((s) => ({ id: s.id, rest: remaining(Number(s.totalDue), s.payments.map(toPay)) }))
}

const toPay = (p: { direction: string; amount: unknown }): StatementPayment => ({ direction: p.direction as StatementPayment['direction'], amount: Number(p.amount) })

const NO_DEAL = { facts: { collected: 0, refunds: 0, discounts: 0, sessionsHeld: 0, sessionsCancelledByPartner: 0, students: 0, groups: 0, months: 0, groupIds: [] as string[] }, result: { lines: [], shareTotal: 0, balanceForTechNova: 0, sessionsCounted: 0, base: { net: 0, gross: 0 } } }
/** `eventsOf` = the statement whose events are counted again (null = a new one). A partner of events only has no deal and no places. */
async function calculate(partnerId: string, campusId: string | null, from: Date, to: Date, manual: ManualLine[], eventsOf: string | null) {
  const ev0 = await (await import('@/lib/events/partners')).statementEvents(partnerId, to.toISOString().slice(0, 10), eventsOf)
  // S2426: the extras the partner asked for and we did, once, like the events
  const ao = await (await import('./addons')).statementAddons(partnerId, campusId, to.toISOString().slice(0, 10), eventsOf)
  // S2680: the part of a salary this partner carries, once (the first statement made takes it)
  const sf = await (await import('@/lib/payroll/engine')).statementStaff(partnerId, to.toISOString().slice(0, 10), eventsOf)
  const ev = { ids: ev0.ids, lines: [...ev0.lines, ...ao.lines, ...sf.lines], balance: r2(ev0.balance + ao.balance + sf.balance) }
  const main = await findDeal(partnerId, campusId, from, to)
  const places = await scopePlaces(partnerId, campusId, from, to)
  // schools part هـ (17/12): the place deal + every programme deal on the groups of these places
  // (no places = every place has its own deal and its own statement)
  const sc = places.length ? await scopeOutcome(partnerId, main, places, from, to) : null
  if (!sc && !ev.ids.length && !ao.ids.length && !sf.ids.length) return null
  const { facts } = sc ?? NO_DEAL, parts = sc?.parts ?? [], base = sc?.result ?? NO_DEAL.result
  const result = { ...base, lines: [...base.lines, ...ev.lines], balanceForTechNova: r2(base.balanceForTechNova + ev.balance) }
  const dealId = sc ? main?.id ?? parts[0].deal.id : null
  const rests = await openRests(partnerId, campusId, from)
  const previous = r2(rests.reduce((s, x) => s + x.rest, 0))
  const pb = periodBalance(result.balanceForTechNova, manual)
  // 16/12: what the statement changes in TechNova's own money (read by the P&L / month close): see dealAdjustment — per deal,
  // the manual lines going with the first part
  const manualOnly = r2(pb - result.balanceForTechNova)
  const adjustment = parts.reduce((s, p, i) => s + dealAdjustment(p.deal.collector, p.result.balanceForTechNova + (i === 0 ? manualOnly : 0), p.facts), 0) + ev.balance + (parts.length ? 0 : manualOnly)
  const factsOut = { ...facts, adjustment: r2(adjustment) }
  return { dealId, events: ev.ids, addons: ao.ids, staff: sf.ids, facts: factsOut, result, previous, periodBalance: pb, totalDue: r2(pb + previous) }
}

/**
 * One change at a time for all the statements of ONE partner, not per statement (night 25/12): approving a statement carries
 * the rest of the earlier ones into it, so a payment on an earlier one at that moment was asked for a second time in the new.
 */
const onePerPartner = <T>(partnerId: string, fn: () => Promise<Outcome<T>>) => withNamedLock(`tn-pst:${partnerId}`, fn,
  () => fail('CONFLICT', 'The statements of this partner are being changed right now, try again · كشوف الشريك ده بتتعدّل دلوقتي، جرّب تاني'))
async function onStatement<T>(id: string, fn: () => Promise<Outcome<T>>): Promise<Outcome<T>> {
  const s = await prisma.partnerStatement.findUnique({ where: { id }, select: { partnerId: true } })
  return s ? onePerPartner(s.partnerId, fn) : fail('NOT_FOUND', 'Statement not found · الكشف مش موجود')
}

export async function makeStatement(userId: string, partnerId: string, campusId: string | null, from: Date, to: Date): Promise<Outcome<{ id: string }>> {
  return onePerPartner(partnerId, () => makeStatementOnce(userId, partnerId, campusId, from, to))
}

async function makeStatementOnce(userId: string, partnerId: string, campusId: string | null, from: Date, to: Date): Promise<Outcome<{ id: string }>> {
  if (!(await prisma.partner.count({ where: { id: partnerId } }))) return fail('NOT_FOUND', 'Partner not found · الشريك مش موجود')
  if (campusId && !(await prisma.campus.count({ where: { id: campusId, partnerId } }))) return fail('INVALID', 'This place is not one of the partner places · المكان ده مش من أماكن الشريك')
  if (to < from) return fail('INVALID', 'Check the period · راجع الفترة')
  const same = await prisma.partnerStatement.findMany({ where: { partnerId, campusId, status: { not: 'CANCELLED' } }, select: { periodFrom: true, periodTo: true, number: true } })
  const clash = same.find((s) => overlaps({ from, to }, { from: s.periodFrom, to: s.periodTo }))
  if (clash) return fail('CONFLICT', `There is already a statement for this period (${clash.number}) · فيه كشف للفترة دي بالفعل (${clash.number})`)
  const c = await calculate(partnerId, campusId, from, to, [], null)
  if (!c && !campusId && !(await scopePlaces(partnerId, null, from, to)).length) return fail('INVALID', 'كل أماكن الشريك ليها اتفاق خاص — الكشف بيتعمل لكل مكان لوحده · Every place of this partner has its own deal — make a statement per place')
  if (!c) return fail('INVALID', campusId
    ? 'مفيش اتفاق شغال للمكان ده في الفترة دي — ضيفه من تاب «الاتفاق» · No active deal for this place in this period — add one in the Deal tab'
    : 'مفيش اتفاق للشريك كله في الفترة دي — اختار المكان من القايمة · No deal for all the partner places in this period — choose the place')
  // two partners at the same moment get the same number: the later one takes the next
  const row = await withNamedLock('tn-pst-number', async () => prisma.partnerStatement.create({
    data: {
      number: await nextNumber(), partnerId, campusId, dealId: c.dealId, periodFrom: from, periodTo: to, status: 'DRAFT',
      facts: c.facts as unknown as Prisma.InputJsonValue, lines: c.result.lines as unknown as Prisma.InputJsonValue, manualLines: [],
      periodBalance: c.periodBalance, previousBalance: c.previous, totalDue: c.totalDue, createdById: userId,
    },
  }), () => null)
  if (!row) return fail('CONFLICT', 'Another statement is being made right now, try again · فيه كشف تاني بيتعمل دلوقتي، جرّب تاني')
  // events batch 4: an event is in one statement only; one taken by another statement this very moment → count again
  const { claimEvents } = await import('@/lib/events/partners')
  const { claimAddons } = await import('./addons')
  const { claimStaff } = await import('@/lib/payroll/engine')
  const [evOwn, aoOwn, sfOwn] = [await claimEvents(c.events, row.id), await claimAddons(c.addons, row.id), await claimStaff(c.staff, row.id)]
  if (evOwn !== c.events.length || aoOwn !== c.addons.length || sfOwn !== c.staff.length) await recalculateOnce(userId, row.id)
  await audit(userId, 'CREATE', row.id, { period: [from, to], totalDue: c.totalDue })
  try {
    const partner = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true } })
    await notifyUsers((await usersWithPermission('partner_finance', 'approve')).filter((id) => id !== userId), 'PARTNER_STATEMENT', {
      title: `Statement to approve: ${partner?.name ?? ''}`,
      titleAr: `كشف حساب مستني الموافقة: ${partner?.name ?? ''}`,
      message: `${row.number} (${shortDay(from.toISOString().slice(0, 10), false)} → ${shortDay(to.toISOString().slice(0, 10), false)}) is waiting for approval.`,
      messageAr: `${row.number} (من ${shortDay(from.toISOString().slice(0, 10), true)} لحد ${shortDay(to.toISOString().slice(0, 10), true)}) مستني الموافقة.`,
      relatedId: partnerId,
    })
  } catch (err) {
    console.error('[PARTNER_STATEMENT_NOTIFY]', err)
  }
  return { ok: true, value: { id: row.id } }
}

/** Draft only: recalculate from the current numbers (and save the manual lines, if given). S1318: one change at a time. */
export async function recalculate(userId: string, id: string, manual?: ManualLine[], notes?: string | null): Promise<Outcome> {
  return onStatement(id, () => recalculateOnce(userId, id, manual, notes))
}

async function recalculateOnce(userId: string, id: string, manual?: ManualLine[], notes?: string | null): Promise<Outcome> {
  const s = await prisma.partnerStatement.findUnique({ where: { id } })
  if (!s) return fail('NOT_FOUND', 'Statement not found · الكشف مش موجود')
  if (s.status !== 'DRAFT') return fail('CONFLICT', 'Only a draft can change — an approved statement is frozen · المسودة بس اللي تتعدّل — الكشف المعتمد متقفل')
  const lines = manual ?? ((s.manualLines ?? []) as unknown as ManualLine[])
  for (const l of lines) if (!l.label?.trim() || !(Number(l.amount) >= 0)) return fail('INVALID', 'Each manual line needs a name and an amount · كل سطر يدوي محتاج اسم ومبلغ')
  // the events closed since then are tied first; another statement's are never counted
  const ev = await import('@/lib/events/partners')
  await ev.claimEvents((await ev.statementEvents(s.partnerId, s.periodTo.toISOString().slice(0, 10), id)).ids, id)
  const ao = await import('./addons')
  await ao.claimAddons((await ao.statementAddons(s.partnerId, s.campusId, s.periodTo.toISOString().slice(0, 10), id)).ids, id)
  const pr = await import('@/lib/payroll/engine')
  await pr.claimStaff((await pr.statementStaff(s.partnerId, s.periodTo.toISOString().slice(0, 10), id)).ids, id)
  const c = await calculate(s.partnerId, s.campusId, s.periodFrom, s.periodTo, lines, id)
  if (!c) return fail('INVALID', 'There is no active deal for this period · مفيش اتفاق شغال في الفترة دي')
  // S1318: written only while it is STILL a draft — an approval that finished while this was being calculated is never changed
  const w = await prisma.partnerStatement.updateMany({
    where: { id, status: 'DRAFT' },
    data: {
      dealId: c.dealId, facts: c.facts as unknown as Prisma.InputJsonValue, lines: c.result.lines as unknown as Prisma.InputJsonValue,
      manualLines: lines as unknown as Prisma.InputJsonValue, periodBalance: c.periodBalance, previousBalance: c.previous, totalDue: c.totalDue,
      ...(notes !== undefined && { notes: notes?.trim() || null }),
    },
  })
  if (w.count !== 1) return fail('CONFLICT', 'Only a draft can change — an approved statement is frozen · المسودة بس اللي تتعدّل — الكشف المعتمد متقفل')
  await audit(userId, 'UPDATE', id, { manualLines: lines, totalDue: c.totalDue })
  // S816 (owner 24/12): a statement the partner is reviewing changed → it is told the new total (only when the total moved)
  if (s.sharedAt && Math.abs(Number(s.totalDue) - Number(c.totalDue)) > 0.009) {
    try { await (await import('@/lib/partner-portal/receipts')).statementChanged(s.partnerId, s.number, Number(s.totalDue), Number(c.totalDue)) } catch (err) { console.error('[partner-statement] change notice failed', err) }
  }
  return { ok: true, value: null }
}

/** Approve: recalculate one last time, freeze, and move the rest of earlier open statements into this one. */
export async function approveStatement(userId: string, id: string): Promise<Outcome> {
  return onStatement(id, () => approveStatementOnce(userId, id))
}

async function approveStatementOnce(userId: string, id: string): Promise<Outcome> {
  const re = await recalculateOnce(userId, id) // (already inside the lock)
  if (!re.ok) return re
  const s = await prisma.partnerStatement.findUniqueOrThrow({ where: { id } })
  const rests = await openRests(s.partnerId, s.campusId, s.periodFrom)
  await prisma.$transaction([
    prisma.partnerStatement.updateMany({ where: { id: { in: rests.map((r) => r.id) } }, data: { status: 'CARRIED', carriedToId: id } }),
    prisma.partnerStatement.update({ where: { id }, data: { status: Math.abs(Number(s.totalDue)) < 0.01 ? 'PAID' : 'APPROVED', approvedById: userId, approvedAt: new Date() } }),
  ])
  await audit(userId, 'APPROVE', id, { totalDue: Number(s.totalDue), carried: rests.map((r) => r.id) })
  return { ok: true, value: null }
}

export async function deleteDraft(userId: string, id: string): Promise<Outcome> {
  return onStatement(id, () => deleteDraftOnce(userId, id)) // an approval at the same moment: the approved statement is never deleted
}

async function deleteDraftOnce(userId: string, id: string): Promise<Outcome> {
  const s = await prisma.partnerStatement.findUnique({ where: { id } })
  if (!s) return fail('NOT_FOUND', 'Statement not found · الكشف مش موجود')
  if (s.status !== 'DRAFT') return fail('CONFLICT', 'Only a draft can be deleted · المسودة بس اللي تتمسح')
  await prisma.$transaction([prisma.partnerStaffCost.updateMany({ where: { statementId: id }, data: { statementId: null } }), prisma.eventPartner.updateMany({ where: { statementId: id }, data: { statementId: null } }), prisma.partnerAddonOrder.updateMany({ where: { statementId: id }, data: { statementId: null } }), prisma.partnerStatement.delete({ where: { id } })])
  await audit(userId, 'DELETE', id, { number: s.number })
  return { ok: true, value: null }
}

export interface PaymentInput { direction: StatementPayment['direction']; amount: number; method: string; paidAt: string; reference?: string | null; note?: string | null }

export async function addPayment(userId: string, id: string, p: PaymentInput): Promise<Outcome<{ status: string; paymentId?: string; receiptNumber?: string | null }>> {
  return onStatement(id, () => addPaymentOnce(userId, id, p))
}

async function addPaymentOnce(userId: string, id: string, p: PaymentInput): Promise<Outcome<{ status: string; paymentId?: string; receiptNumber?: string | null }>> {
  const s = await prisma.partnerStatement.findUnique({ where: { id }, include: { payments: true } })
  if (!s) return fail('NOT_FOUND', 'Statement not found · الكشف مش موجود')
  if (!OPEN.includes(s.status)) return fail('CONFLICT', s.status === 'DRAFT' ? 'Approve the statement first · وافق على الكشف الأول' : 'This statement is closed · الكشف ده مقفول')
  const pays = s.payments.map(toPay)
  const problem = paymentProblem(Number(s.totalDue), pays, { direction: p.direction, amount: p.amount })
  if (problem) return fail('INVALID', problem)
  const paidAt = new Date(p.paidAt)
  if (Number.isNaN(paidAt.getTime())) return fail('INVALID', 'Choose the payment date · اختار تاريخ الدفع')
  const status = statusAfterPayments(Number(s.totalDue), [...pays, { direction: p.direction, amount: p.amount }])
  // S2421 (owner 24/12): money IN from the partner gets a numbered receipt (the number is taken inside the same transaction)
  const payment = await prisma.$transaction(async (tx) => {
    const receiptNumber = p.direction === 'PARTNER_TO_TECHNOVA' ? await takeNumber(tx, { prefix: `TN-PRC-${paidAt.getUTCFullYear()}-`, pad: 5, table: 'PartnerStatementPayment', column: 'receiptNumber' }) : null
    const row = await tx.partnerStatementPayment.create({ data: { statementId: id, direction: p.direction, amount: p.amount, method: p.method.trim(), paidAt, reference: p.reference?.trim() || null, note: p.note?.trim() || null, recordedById: userId, receiptNumber }, select: { id: true, receiptNumber: true } })
    await tx.partnerStatement.update({ where: { id }, data: { status } })
    return row
  })
  await audit(userId, 'PAYMENT', id, { direction: p.direction, amount: p.amount, method: p.method })
  // S820: money the partner held for us goes out of its «held» account
  try { await (await import('./held')).afterStatementPayment(id, p.direction, p.amount, paidAt, status) } catch (err) { console.error('[partner-held] settle failed', err) }
  // S2421 + S819: the partner hears of it — a receipt for money it paid, «confirm you received it» for money we paid
  try { await (await import('@/lib/partner-portal/receipts')).afterPartnerPayment(s.partnerId, s.number, payment.id, p.direction, p.amount, payment.receiptNumber, { quiet: !!p.note?.startsWith('Transfer picture') }) } catch (err) { console.error('[partner-receipt] tell failed', err) }
  return { ok: true, value: { status, paymentId: payment.id, receiptNumber: payment.receiptNumber } }
}

export async function listStatements(partnerId: string) {
  const rows = await prisma.partnerStatement.findMany({ where: { partnerId }, orderBy: { periodFrom: 'desc' }, include: { payments: { orderBy: { paidAt: 'asc' } } } })
  return rows.map((s) => ({ ...shape(s), payments: s.payments.map((p) => ({ ...p, amount: Number(p.amount) })) }))
}

export async function getStatement(id: string) {
  const s = await prisma.partnerStatement.findUnique({ where: { id }, include: { payments: { orderBy: { paidAt: 'asc' } }, partner: { select: { id: true, name: true, kind: true } } } })
  if (!s) return null
  const place = s.campusId ? await prisma.campus.findUnique({ where: { id: s.campusId }, select: { name: true } }) : null
  return { ...shape(s), partner: s.partner, placeName: place?.name ?? null, payments: s.payments.map((p) => ({ ...p, amount: Number(p.amount) })) }
}

function shape(s: { totalDue: unknown; periodBalance: unknown; previousBalance: unknown; payments: { direction: string; amount: unknown }[] } & Record<string, unknown>) {
  const pays = s.payments.map(toPay)
  return { ...s, totalDue: Number(s.totalDue), periodBalance: Number(s.periodBalance), previousBalance: Number(s.previousBalance), rest: remaining(Number(s.totalDue), pays) }
}

/** Open money per partner (for the overview / reports): rest of open statements, from TechNova's side. */
export async function openBalances() {
  const rows = await prisma.partnerStatement.findMany({ where: { status: { in: OPEN } }, include: { payments: true, partner: { select: { id: true, name: true } } } })
  const by = new Map<string, { partnerId: string; name: string; rest: number }>()
  for (const s of rows) {
    const k = s.partnerId
    const cur = by.get(k) ?? { partnerId: k, name: s.partner.name, rest: 0 }
    cur.rest = r2(cur.rest + remaining(Number(s.totalDue), s.payments.map(toPay)))
    by.set(k, cur)
  }
  return [...by.values()]
}
