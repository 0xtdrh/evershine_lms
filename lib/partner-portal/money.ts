/**
 * Partners B2 — the money between us and a partner body: what the portal shows of the statements («how it was computed»),
 * the objection, the transfer picture, and what the system does by itself (monthly statement, approve after N days with
 * no objection, late reminders, «stop new groups?» for the owner). Pure rules = ./money-rules.ts.
 * The statements themselves stay in lib/partners/statement-engine.ts (one place makes, approves and pays a statement).
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionDay } from '@/lib/dates/session-day'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { addPayment, approveStatement, makeStatement } from '@/lib/partners/statement-engine'
import { remaining } from '@/lib/partners/statement'
import type { DealLine } from '@/lib/partners/deal'
import type { ManualLine } from '@/lib/partners/statement'
import { bytesMatchType } from '@/lib/staff/hr-rules'
import { placeWhere, type PortalCtx } from './server'
import { partnerText, type PartnerTemplateKey } from './message-texts'
import type { Vars } from '@/lib/messages/render'
import {
  autoApproveDay, autoStatementDay, blockSuggested, cleanMoney, lateDays, lineForPartner, objectionProblem, partnerSees, portalState, previousMonth, proofProblem, PROOF_MAX_BYTES, PROOF_TYPES,
  remindDue, seesMoney, sideOf, termsToClose, type MoneySettings, type ProofInput,
} from './money-rules'

type Fail = { ok: false; code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'FORBIDDEN'; message: string }
export type Outcome<T = unknown> = { ok: true; value: T } | Fail
const bad = (message: string, code: Fail['code'] = 'INVALID'): Fail => ({ ok: false, code, message })
const KEY = 'partners.money'
const dayOf = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const day = (v: string) => new Date(`${v}T00:00:00.000Z`)
const toPay = (p: { direction: string; amount: unknown }) => ({ direction: p.direction as 'PARTNER_TO_TECHNOVA' | 'TECHNOVA_TO_PARTNER', amount: Number(p.amount) })
const OPEN = ['APPROVED', 'PARTIAL']

export async function moneySettings(): Promise<MoneySettings> { return cleanMoney(await getSetting<unknown>(KEY, null)) }
export async function saveMoneySettings(userId: string, raw: unknown): Promise<MoneySettings> {
  const next = cleanMoney(raw)
  await setSetting(KEY, next, userId)
  return next
}

/** The people at the partner who read money: its active managers. */
async function partnerManagers(partnerId: string): Promise<string[]> {
  return (await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', partnerRole: 'MANAGER', isActive: true }, select: { id: true } })).map((u) => u.id)
}
async function tellStaff(partnerId: string, key: 'PARTNER_STATEMENT' | 'PARTNER_MONEY', title: string, titleAr: string, who: 'approve' | 'read' = 'approve') {
  try {
    const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, accountManagerId: true } })
    const ids = [...(await usersWithPermission('partner_finance', who)), p?.accountManagerId]
    await notifyUsers(ids, key, { title, titleAr, message: p?.name ?? '', messageAr: p?.name ?? '', relatedId: partnerId })
  } catch (err) { console.error('[partner-money] notify failed', err) }
}
/** S1127: a message the team may reword (message templates screen) */
async function tellPartnerT(partnerId: string, key: PartnerTemplateKey, both: Vars, en: Vars = {}, ar: Vars = {}) {
  try {
    const m = await partnerText(key, both, en, ar)
    await tellPartner(partnerId, m.title, m.titleAr, m.message, m.messageAr)
  } catch (err) { console.error('[partner-money] template failed', key, err) }
}
async function tellPartner(partnerId: string, title: string, titleAr: string, message: string, messageAr: string) {
  try { await notifyUsers(await partnerManagers(partnerId), 'PARTNER_STATEMENT', { title, titleAr, message, messageAr, relatedId: partnerId }) } catch (err) { console.error('[partner-money] notify failed', err) }
}

// ── staff: show a draft to the partner ───────────────────────────────────────
export async function shareStatement(id: string, settings?: MoneySettings, opts: { silent?: boolean } = {}): Promise<Outcome<{ autoApproveOn: string }>> {
  const s = await prisma.partnerStatement.findUnique({ where: { id }, select: { id: true, status: true, sharedAt: true, partnerId: true, number: true } })
  if (!s) return bad('Statement not found · الكشف مش موجود', 'NOT_FOUND')
  if (s.status !== 'DRAFT') return bad('Only a draft is sent for review · المسودة بس هي اللي بتتبعت للمراجعة', 'CONFLICT')
  const on = autoApproveDay(cairoToday(), settings ?? (await moneySettings()))
  await prisma.partnerStatement.update({ where: { id }, data: { sharedAt: s.sharedAt ?? new Date(), autoApproveOn: day(on) } })
  // S2413: a monthly statement made by the job is told inside the month's report message (lib/partner-portal/report-send.ts)
  if (!opts.silent) await tellPartnerT(s.partnerId, 'PARTNER_STATEMENT_READY', { number: s.number }, { date: sessionDay(String(on), false) }, { date: sessionDay(String(on), true) })
  return { ok: true, value: { autoApproveOn: on } }
}

// ── the portal ───────────────────────────────────────────────────────────────
async function hasStatements(partnerId: string) {
  return (await prisma.partnerDeal.count({ where: { partnerId } })) > 0 || (await prisma.partnerStatement.count({ where: { partnerId } })) > 0
}
/** May this person open the money screen? (manager of a body that has a deal or a statement) */
export async function moneyAllowed(ctx: PortalCtx): Promise<boolean> {
  if (ctx.demo) return ctx.demo !== 'REFERRAL' && ctx.demo !== 'SPONSOR' && ctx.demo !== 'EVENTS'
  return seesMoney(ctx.role, await hasStatements(ctx.partnerId))
}

type Row = { id: string; number: string; status: string; sharedAt: Date | null; autoApproveOn: Date | null; periodFrom: Date; periodTo: Date; campusId: string | null; totalDue: unknown; periodBalance: unknown; previousBalance: unknown; approvedAt: Date | null; lines: unknown; manualLines: unknown; payments: { id: string; direction: string; amount: unknown; method: string; paidAt: Date }[] }
function card(s: Row, openObjection: boolean, placeName: string | null, today: string, settings: MoneySettings) {
  const rest = remaining(Number(s.totalDue), s.payments.map(toPay))
  return {
    id: s.id, number: s.number, from: dayOf(s.periodFrom), to: dayOf(s.periodTo), place: placeName,
    state: portalState(s.status, openObjection), total: sideOf(Number(s.totalDue)), rest: sideOf(rest),
    autoApproveOn: s.status === 'DRAFT' && !openObjection ? dayOf(s.autoApproveOn) : null,
    late: OPEN.includes(s.status) ? lateDays(dayOf(s.approvedAt), rest, today) >= settings.lateRemindDays : false,
  }
}

export async function portalStatements(ctx: PortalCtx) {
  const [rows, openRows, settings, objections, partner] = await Promise.all([
    prisma.partnerStatement.findMany({ where: { partnerId: ctx.partnerId, ...placeWhere(ctx), status: { not: 'CANCELLED' } }, orderBy: { periodFrom: 'desc' }, take: 60, include: { payments: true } }),
    // the balance counts EVERY open statement of THIS partner (the shown list stays capped)
    prisma.partnerStatement.findMany({ where: { partnerId: ctx.partnerId, ...placeWhere(ctx), status: { in: OPEN } }, select: { status: true, sharedAt: true, totalDue: true, payments: true, campusId: true } }),
    moneySettings(),
    prisma.partnerObjection.findMany({ where: { partnerId: ctx.partnerId, status: 'OPEN' }, select: { statementId: true } }),
    prisma.partner.findUnique({ where: { id: ctx.partnerId }, select: { newGroupsBlockedAt: true } }),
  ])
  const seen = rows.filter(partnerSees)
  const places = await prisma.campus.findMany({ where: { partnerId: ctx.partnerId, ...(ctx.places?.length && { id: { in: ctx.places } }) }, select: { id: true, name: true } })
  const open = new Set(objections.map((o) => o.statementId))
  const today = cairoToday()
  const cards = seen.map((s) => card(s as unknown as Row, open.has(s.id), places.find((p) => p.id === s.campusId)?.name ?? null, today, settings))
  // one number at the top: what is open between us, from the partner's side
  const openRest = openRows.filter(partnerSees).reduce((sum, s) => sum + remaining(Number(s.totalDue), s.payments.map(toPay)), 0)
  // S2422 (owner 24/12): the combined view for the partner's management — what is open per branch (one branch = no split)
  const byPlace = new Map<string, number>()
  for (const s of openRows.filter(partnerSees)) byPlace.set(s.campusId ?? '', (byPlace.get(s.campusId ?? '') ?? 0) + remaining(Number(s.totalDue), s.payments.map(toPay)))
  const branches = byPlace.size > 1 || (byPlace.size === 1 && places.length > 1)
    ? [...byPlace].map(([id, rest]) => ({ place: id ? places.find((p) => p.id === id)?.name ?? '' : null, rest: sideOf(rest) })).sort((a, b) => (a.place ?? '').localeCompare(b.place ?? ''))
    : []
  return { branches, balance: sideOf(openRest), toReview: cards.filter((c) => c.state === 'REVIEW').length, statements: cards, newGroupsStopped: !!partner?.newGroupsBlockedAt, autoApproveDays: settings.autoApproveDays }
}

export async function portalStatement(ctx: PortalCtx, id: string) {
  const s = await prisma.partnerStatement.findFirst({ where: { id, partnerId: ctx.partnerId, ...placeWhere(ctx) }, include: { payments: { orderBy: { paidAt: 'asc' } } } })
  if (!s || !partnerSees(s)) return null
  const [settings, objections, proofs, place] = await Promise.all([
    moneySettings(),
    prisma.partnerObjection.findMany({ where: { statementId: id }, orderBy: { createdAt: 'asc' }, select: { id: true, text: true, status: true, answer: true, createdAt: true, answeredAt: true } }),
    prisma.partnerPaymentProof.findMany({ where: { statementId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, amount: true, method: true, paidOn: true, status: true, note: true, createdAt: true } }),
    s.campusId ? prisma.campus.findUnique({ where: { id: s.campusId }, select: { name: true } }) : null,
  ])
  const openObjection = objections.some((o) => o.status === 'OPEN')
  const lines = [
    ...((s.lines ?? []) as unknown as DealLine[]).map(lineForPartner),
    ...((s.manualLines ?? []) as unknown as ManualLine[]).map((m) => ({ ...lineForPartner({ label: m.label, amount: m.amount, payer: m.payer }), reason: m.reason ?? null })),
  ]
  return {
    ...card(s as unknown as Row, openObjection, place?.name ?? null, cairoToday(), settings),
    lines, period: sideOf(Number(s.periodBalance)), previous: sideOf(Number(s.previousBalance)),
    // S2421 + S819: money you paid has a receipt number; money we paid waits for «received»
    payments: s.payments.map((p) => ({ id: p.id, youPaid: p.direction === 'PARTNER_TO_TECHNOVA', amount: Number(p.amount), method: p.method, paidOn: dayOf(p.paidAt), receipt: p.receiptNumber, receivedAt: p.receivedAt, canConfirm: !ctx.preview && ctx.role === 'MANAGER' && p.direction === 'TECHNOVA_TO_PARTNER' && !p.receivedAt })),
    // S818: where to send money (Settings → Payments)
    accounts: (await (await import('./receipts')).ourAccounts()),
    objections: objections.map((o) => ({ id: o.id, text: o.text, open: o.status === 'OPEN', answer: o.answer, at: o.createdAt, answeredAt: o.answeredAt })),
    proofs: proofs.map((p) => ({ id: p.id, amount: Number(p.amount), method: p.method, paidOn: p.paidOn, status: p.status, note: p.note, at: p.createdAt })),
    canObject: !ctx.preview && s.status === 'DRAFT' && !openObjection,
    canProof: !ctx.preview && OPEN.includes(s.status) && remaining(Number(s.totalDue), s.payments.map(toPay)) > 0.009,
  }
}

export async function objectStatement(ctx: PortalCtx, id: string, text: unknown): Promise<Outcome<{ id: string }>> {
  if (ctx.preview) return bad('A look only · معاينة بس', 'FORBIDDEN')
  const s = await prisma.partnerStatement.findFirst({ where: { id, partnerId: ctx.partnerId, ...placeWhere(ctx) }, select: { id: true, status: true, sharedAt: true, number: true } })
  if (!s || !partnerSees(s)) return bad('Statement not found · الكشف مش موجود', 'NOT_FOUND')
  const t = String(text ?? '').trim().slice(0, 2000)
  const open = await prisma.partnerObjection.count({ where: { statementId: id, status: 'OPEN' } })
  const problem = objectionProblem(s.status, !!s.sharedAt, open > 0, t)
  if (problem) return bad(problem, 'CONFLICT')
  const row = await prisma.partnerObjection.create({ data: { statementId: id, partnerId: ctx.partnerId, byUserId: ctx.userId, text: t }, select: { id: true } })
  await tellStaff(ctx.partnerId, 'PARTNER_MONEY', `Objection on statement ${s.number}`, `اعتراض على كشف الحساب ${s.number}`)
  return { ok: true, value: row }
}

export interface ProofUpload extends ProofInput { fileName: unknown; mime: unknown; data: Uint8Array }
export async function sendProof(ctx: PortalCtx, id: string, p: ProofUpload): Promise<Outcome<{ id: string }>> {
  if (ctx.preview) return bad('A look only · معاينة بس', 'FORBIDDEN')
  const s = await prisma.partnerStatement.findFirst({ where: { id, partnerId: ctx.partnerId, ...placeWhere(ctx) }, include: { payments: true } })
  if (!s || !partnerSees(s)) return bad('Statement not found · الكشف مش موجود', 'NOT_FOUND')
  const pending = await prisma.partnerPaymentProof.findMany({ where: { statementId: id, status: 'PENDING' }, select: { amount: true } })
  // a file is 3 MB in our database: a body cannot fill it with pictures on one statement
  if ((await prisma.partnerPaymentProof.count({ where: { statementId: id } })) >= 15) return bad('Too many pictures on this statement — talk to TechNova · صور كتير على الكشف ده — كلّم TechNova', 'CONFLICT')
  if (pending.length >= 5) return bad('Wait until we check the pictures you sent · استنى لما نراجع الصور اللي بعتّها', 'CONFLICT')
  const rest = remaining(Number(s.totalDue), s.payments.map(toPay))
  const problem = proofProblem(s.status, rest, p, cairoToday(), pending.reduce((x, y) => x + Number(y.amount), 0))
  if (problem) return bad(problem)
  const mime = String(p.mime ?? '')
  if (!PROOF_TYPES.includes(mime)) return bad('A picture (JPG / PNG / WebP) or a PDF only · صورة (JPG / PNG / WebP) أو PDF بس')
  if (!p.data?.length || p.data.length > PROOF_MAX_BYTES) return bad('The file is empty or above 3 MB · الملف فاضي أو أكبر من 3 ميجا')
  if (!bytesMatchType(mime, p.data)) return bad('The file is not what its name says · الملف مش من النوع اللي اسمه بيقوله')
  const fileName = String(p.fileName ?? 'transfer').replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 150) || 'transfer'
  const amount = Math.round(Number(p.amount) * 100) / 100, reference = String(p.reference ?? '').trim().slice(0, 120) || null
  // the statement row is held while we look again: a double press cannot send the same transfer twice (14/12)
  const row = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM PartnerStatement WHERE id = ${id} FOR UPDATE`
    const waiting = await tx.partnerPaymentProof.findMany({ where: { statementId: id, status: 'PENDING' }, select: { amount: true, paidOn: true, reference: true } })
    if (waiting.some((w) => Number(w.amount) === amount && w.paidOn === String(p.paidOn) && w.reference === reference)) return null
    if (proofProblem(s.status, rest, p, cairoToday(), waiting.reduce((x, y) => x + Number(y.amount), 0))) return null
    return tx.partnerPaymentProof.create({
      data: { statementId: id, partnerId: ctx.partnerId, byUserId: ctx.userId, amount, method: String(p.method).trim().slice(0, 50), paidOn: String(p.paidOn), reference, fileName, mime, size: p.data.length, data: Buffer.from(p.data) },
      select: { id: true },
    })
  })
  if (!row) return bad('You already sent this transfer — we are checking it · بعتّ التحويل ده قبل كده وبنراجعه', 'CONFLICT')
  await tellStaff(ctx.partnerId, 'PARTNER_MONEY', `Transfer picture on statement ${s.number}`, `صورة تحويل على كشف الحساب ${s.number}`, 'read')
  return { ok: true, value: row }
}

// ── staff side ───────────────────────────────────────────────────────────────
/** What waits for us on a partner: objections, transfer pictures (never the bytes), late statements. */
export async function staffMoney(partnerId: string) {
  const [objections, proofs, statements, settings, partner] = await Promise.all([
    prisma.partnerObjection.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 40 }),
    prisma.partnerPaymentProof.findMany({ where: { partnerId }, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, statementId: true, amount: true, method: true, paidOn: true, reference: true, fileName: true, status: true, note: true, createdAt: true, byUserId: true } }),
    prisma.partnerStatement.findMany({ where: { partnerId, status: { not: 'CANCELLED' } }, include: { payments: true }, orderBy: { periodFrom: 'desc' }, take: 80 }),
    moneySettings(),
    prisma.partner.findUnique({ where: { id: partnerId }, select: { newGroupsBlockedAt: true } }),
  ])
  const numberOf = new Map(statements.map((s) => [s.id, s.number]))
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set([...objections.map((o) => o.byUserId), ...proofs.map((p) => p.byUserId)])] } }, select: { id: true, displayName: true } })
  const who = (id: string) => users.find((u) => u.id === id)?.displayName ?? ''
  const today = cairoToday()
  const late = statements.filter((s) => OPEN.includes(s.status)).map((s) => ({ id: s.id, number: s.number, days: lateDays(dayOf(s.approvedAt), remaining(Number(s.totalDue), s.payments.map(toPay)), today), rest: remaining(Number(s.totalDue), s.payments.map(toPay)) })).filter((l) => l.days >= settings.lateRemindDays)
  return {
    objections: objections.map((o) => ({ id: o.id, statementId: o.statementId, number: numberOf.get(o.statementId) ?? '', text: o.text, open: o.status === 'OPEN', answer: o.answer, by: who(o.byUserId), at: o.createdAt })),
    proofs: proofs.map((p) => ({ ...p, amount: Number(p.amount), number: numberOf.get(p.statementId) ?? '', by: who(p.byUserId) })),
    shared: Object.fromEntries(statements.map((s) => [s.id, { sharedAt: s.sharedAt, autoApproveOn: dayOf(s.autoApproveOn), auto: s.auto }])),
    late, blockSuggested: late.some((l) => blockSuggested(l.days, settings)), newGroupsBlockedAt: partner?.newGroupsBlockedAt ?? null, settings,
  }
}

export async function answerObjection(userId: string, partnerId: string, objectionId: string, answer: unknown): Promise<Outcome> {
  const o = await prisma.partnerObjection.findFirst({ where: { id: objectionId, partnerId } })
  if (!o) return bad('Objection not found · الاعتراض مش موجود', 'NOT_FOUND')
  if (o.status !== 'OPEN') return bad('Already answered · اترد عليه قبل كده', 'CONFLICT')
  const text = String(answer ?? '').trim().slice(0, 2000)
  if (text.length < 3) return bad('Write the answer · اكتب الرد')
  await prisma.partnerObjection.update({ where: { id: objectionId }, data: { status: 'ANSWERED', answer: text, answeredById: userId, answeredAt: new Date() } })
  // the days to object start again from the answer (the partner reads it first)
  const s = await prisma.partnerStatement.findUnique({ where: { id: o.statementId }, select: { status: true, number: true } })
  if (s?.status === 'DRAFT') await prisma.partnerStatement.update({ where: { id: o.statementId }, data: { autoApproveOn: day(autoApproveDay(cairoToday(), await moneySettings())) } })
  await tellPartner(partnerId, `We answered your objection on ${s?.number ?? ''}`, `ردّينا على اعتراضك على ${s?.number ?? ''}`, text.slice(0, 200), text.slice(0, 200))
  return { ok: true, value: null }
}

export async function readProof(partnerId: string, proofId: string) {
  return prisma.partnerPaymentProof.findFirst({ where: { id: proofId, partnerId }, select: { data: true, mime: true, fileName: true } })
}

/** Accept = the payment is recorded on the statement by the normal rules (it can still refuse, e.g. more than the rest). */
export async function decideProof(userId: string, partnerId: string, proofId: string, accept: boolean, note: unknown): Promise<Outcome<{ status: string }>> {
  const p = await prisma.partnerPaymentProof.findFirst({ where: { id: proofId, partnerId }, select: { id: true, statementId: true, amount: true, method: true, paidOn: true, reference: true, status: true } })
  if (!p) return bad('Not found · مش موجود', 'NOT_FOUND')
  const why = String(note ?? '').trim().slice(0, 300) || null
  if (!accept && !why) return bad('Write why it is refused (the partner reads it) · اكتب سبب الرفض (الشريك هيقراه)')
  // claim it first: two people deciding at the same moment record one payment
  const claimed = await prisma.partnerPaymentProof.updateMany({ where: { id: proofId, status: 'PENDING' }, data: { status: accept ? 'ACCEPTED' : 'REJECTED', decidedById: userId, decidedAt: new Date(), note: why } })
  if (!claimed.count) return bad('Already decided · اتقرر فيه قبل كده', 'CONFLICT')
  const number = (await prisma.partnerStatement.findUnique({ where: { id: p.statementId }, select: { number: true } }))?.number ?? ''
  if (!accept) {
    await tellPartner(partnerId, `The transfer picture on ${number} was not accepted`, `صورة التحويل على ${number} ماتقبلتش`, why ?? '', why ?? '')
    return { ok: true, value: { status: 'REJECTED' } }
  }
  const paid = await addPayment(userId, p.statementId, { direction: 'PARTNER_TO_TECHNOVA', amount: Number(p.amount), method: p.method, paidAt: `${p.paidOn}T12:00:00.000Z`, reference: p.reference, note: `Transfer picture ${proofId}` })
  if (!paid.ok) {
    await prisma.partnerPaymentProof.update({ where: { id: proofId }, data: { status: 'PENDING', decidedById: null, decidedAt: null } })
    return paid as Fail
  }
  const pay = await prisma.partnerStatementPayment.findFirst({ where: { statementId: p.statementId, note: `Transfer picture ${proofId}` }, select: { id: true } })
  if (pay) await prisma.partnerPaymentProof.update({ where: { id: proofId }, data: { paymentId: pay.id } })
  await tellPartnerT(partnerId, 'PARTNER_PAYMENT_RECEIVED', { number, amount: String(Number(p.amount)) })
  return { ok: true, value: { status: 'ACCEPTED' } }
}

/** The owner stops / allows new groups at a partner whose money is late (never by itself). */
export async function setGroupsBlock(userId: string, partnerId: string, blocked: boolean): Promise<Outcome> {
  if (!(await prisma.partner.count({ where: { id: partnerId } }))) return bad('Partner not found · الجهة مش موجودة', 'NOT_FOUND')
  await prisma.partner.update({ where: { id: partnerId }, data: blocked ? { newGroupsBlockedAt: new Date(), newGroupsBlockedById: userId } : { newGroupsBlockedAt: null, newGroupsBlockedById: null } })
  return { ok: true, value: null }
}
/** For POST /api/groups: is this place at a partner whose new groups are stopped? */
export async function newGroupsStopped(campusId: string): Promise<boolean> {
  const c = await prisma.campus.findUnique({ where: { id: campusId }, select: { partnerId: true } })
  if (!c?.partnerId) return false
  return !!(await prisma.partner.findUnique({ where: { id: c.partnerId }, select: { newGroupsBlockedAt: true } }))?.newGroupsBlockedAt
}

// ── by itself, every day ─────────────────────────────────────────────────────
async function systemUser(): Promise<string | null> {
  return (await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id ?? null
}

/** Last month's statement for every scope (partner + place) that has a monthly deal and no statement of that period yet. */
async function makeMonthly(sys: string, settings: MoneySettings, today: string, partnerId?: string): Promise<number> {
  const m = previousMonth(today)
  const deals = await prisma.partnerDeal.findMany({
    where: { isActive: true, period: 'MONTH', validFrom: { lte: day(m.to) }, OR: [{ validTo: null }, { validTo: { gte: day(m.from) } }], partner: { isActive: true }, ...(partnerId && { partnerId }) },
    select: { partnerId: true, campusId: true },
  })
  const seen = new Set<string>()
  let made = 0
  for (const d of deals) {
    const k = `${d.partnerId}:${d.campusId ?? ''}`
    if (seen.has(k)) continue
    seen.add(k)
    try {
      const r = await makeStatement(sys, d.partnerId, d.campusId, day(m.from), day(m.to))
      if (!r.ok) continue // a statement of that period exists, or no deal covers it
      await prisma.partnerStatement.update({ where: { id: r.value.id }, data: { auto: true } })
      await shareOrHold(r.value.id, settings, !partnerId)
      made++
    } catch (err) { console.error('[partner-money] monthly statement failed', d.partnerId, err) }
  }
  // events batch 4: a partner with closed events and no deal gets its statement too
  for (const id of await (await import('@/lib/events/partners')).partnersToSettle(m.to, partnerId)) {
    try {
      const r = await makeStatement(sys, id, null, day(m.from), day(m.to))
      if (!r.ok) continue
      await prisma.partnerStatement.update({ where: { id: r.value.id }, data: { auto: true } })
      await shareOrHold(r.value.id, settings, !partnerId)
      made++
    } catch (err) { console.error('[partner-money] events statement failed', id, err) }
  }
  return made
}
/** S1340 (owner 18/12): an automatic statement that comes out at 0 EGP usually means the sessions were not recorded — it is
 *  NOT sent to the partner by itself; the team is told to check and send it by hand. (A staff press of «make it now» is the
 *  team's own choice: shared as before.) */
async function shareOrHold(id: string, settings: MoneySettings, byJob: boolean) {
  const s = await prisma.partnerStatement.findUnique({ where: { id }, select: { number: true, partnerId: true, periodBalance: true, periodFrom: true, periodTo: true } })
  if (!s) return
  if (byJob && Number(s.periodBalance) === 0) {
    await tellStaff(s.partnerId, 'PARTNER_STATEMENT', `Statement ${s.number} came out at 0 EGP — check the sessions are recorded, then send it yourself`, `كشف ${s.number} طلع 0 ج.م — اتأكد إن الحصص متسجلة، وبعدين ابعته بنفسك`, 'read')
    return
  }
  if (!settings.autoShare) return
  // S2413 (owner 24/12): a one-month statement made by the job goes in the month's report message, not a message of its own
  const oneMonth = s.periodFrom.toISOString().slice(0, 7) === s.periodTo.toISOString().slice(0, 7)
  const r = byJob && oneMonth ? (await (await import('@/lib/partners/settings')).partnerPrefs(s.partnerId)).reports : null
  await shareStatement(id, settings, { silent: !!r && r.monthly && r.withStatement })
}
/** S1123: the statement of a term that just ended, for every active term deal (same switch + sharing as the monthly one). */
async function makeTermly(sys: string, settings: MoneySettings, today: string): Promise<number> {
  const deals = await prisma.partnerDeal.findMany({ where: { isActive: true, period: 'TERM', partner: { isActive: true } }, select: { partnerId: true, campusId: true, terms: true } })
  let made = 0
  for (const d of deals) {
    const terms = Array.isArray(d.terms) ? (d.terms as { name: string; from: string; to: string }[]) : []
    for (const t of termsToClose(terms, today)) {
      try {
        const r = await makeStatement(sys, d.partnerId, d.campusId, day(t.from), day(t.to))
        if (!r.ok) continue // already made, or no deal covers it
        await prisma.partnerStatement.update({ where: { id: r.value.id }, data: { auto: true } })
        await shareOrHold(r.value.id, settings, true)
        made++
      } catch (err) { console.error('[partner-money] term statement failed', d.partnerId, t.name, err) }
    }
  }
  return made
}
/** Staff button: make last month's statement of ONE partner now (any day of the month). */
export async function monthlyNow(userId: string, partnerId: string): Promise<Outcome<{ made: number }>> {
  if (!(await prisma.partner.count({ where: { id: partnerId } }))) return bad('Partner not found · الجهة مش موجودة', 'NOT_FOUND')
  const made = await makeMonthly(userId, await moneySettings(), cairoToday(), partnerId)
  return made ? { ok: true, value: { made } } : bad('Nothing to make: last month already has a statement, or no monthly deal covers it · مفيش حاجة تتعمل: الشهر اللي فات له كشف، أو مفيش اتفاق شهري بيغطيه', 'CONFLICT')
}

export async function partnerMoneyJob(today = cairoToday()) {
  const settings = await moneySettings()
  const sys = await systemUser()
  const out = { made: 0, approved: 0, reminded: 0, toBlock: 0 }
  if (!sys) return out

  // 1) the monthly statement of last month, for every scope that has a monthly deal and no statement yet
  if (settings.autoStatements && autoStatementDay(today)) out.made = await makeMonthly(sys, settings, today)
  // S1123: and a term deal's statement right after its term ends
  if (settings.autoStatements) out.made += await makeTermly(sys, settings, today)

  // 2) shared drafts whose days are over, with no open objection, approve themselves
  const due = await prisma.partnerStatement.findMany({ where: { status: 'DRAFT', sharedAt: { not: null }, autoApproveOn: { lte: day(today) } }, select: { id: true, partnerId: true, number: true } })
  for (const s of due) {
    if (await prisma.partnerObjection.count({ where: { statementId: s.id, status: 'OPEN' } })) continue
    try {
      const r = await approveStatement(sys, s.id)
      if (!r.ok) continue
      out.approved++
      await tellPartnerT(s.partnerId, 'PARTNER_STATEMENT_APPROVED', { number: s.number })
    } catch (err) { console.error('[partner-money] auto approve failed', s.id, err) }
  }

  // 3) late money: remind the partner and us; long late → the owner decides about new groups
  const open = await prisma.partnerStatement.findMany({ where: { status: { in: OPEN } }, include: { payments: true } })
  const longLate = new Set<string>()
  for (const s of open) {
    const rest = remaining(Number(s.totalDue), s.payments.map(toPay))
    const late = lateDays(dayOf(s.approvedAt), rest, today)
    if (blockSuggested(late, settings)) longLate.add(s.partnerId)
    if (!remindDue(late, dayOf(s.remindedAt), today, settings)) continue
    await prisma.partnerStatement.update({ where: { id: s.id }, data: { remindedAt: new Date() } })
    await tellPartnerT(s.partnerId, 'PARTNER_PAYMENT_LATE', { number: s.number, amount: String(rest) }, { days: String(late) }, { days: arCount(late, AR_NOUN.day) })
    await tellStaff(s.partnerId, 'PARTNER_MONEY', `Late: statement ${s.number} (${late} days)`, `متأخر: كشف الحساب ${s.number} (${arCount(late, AR_NOUN.day)})`)
    out.reminded++
  }
  out.toBlock = longLate.size ? await prisma.partner.count({ where: { id: { in: [...longLate] }, newGroupsBlockedAt: null } }) : 0
  return out
}

/** Today's work: objections to answer, transfer pictures to check, partners long late (owner decides about new groups). */
export async function moneyCounts() {
  const settings = await moneySettings()
  const [objections, proofs, open] = await Promise.all([
    prisma.partnerObjection.count({ where: { status: 'OPEN' } }),
    prisma.partnerPaymentProof.count({ where: { status: 'PENDING' } }),
    prisma.partnerStatement.findMany({ where: { status: { in: OPEN } }, include: { payments: true, partner: { select: { newGroupsBlockedAt: true } } } }),
  ])
  const today = cairoToday()
  const long = new Set(open.filter((s) => !s.partner.newGroupsBlockedAt && blockSuggested(lateDays(dayOf(s.approvedAt), remaining(Number(s.totalDue), s.payments.map(toPay)), today), settings)).map((s) => s.partnerId))
  return { objections, proofs, longLate: long.size }
}
