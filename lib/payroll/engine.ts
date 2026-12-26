/**
 * Pay deals, the payroll sheet of a month, advances, new-student credits (S2680, S2725) — server only. Pure rules: ./rules.
 * The sheet is COUNTED every time it is opened, from the approved deals, the instructor pay statement, one-time extras,
 * advances and what changed since the months already paid. «Approve and pay» freezes it: one salary slip a person (paid,
 * approved) + a PaySheet row. A PaySheet counts only while its slip is alive (not deleted, cancelled or rejected).
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoMidnight, cairoNextMidnight, cairoToday } from '@/lib/dates/cairo'
import { withNamedLock } from '@/lib/db/named-lock'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { payablePeople, type Payable } from '@/lib/salaries/people'
import { slipForMonth, slipMonthText, type StatementSlip } from '@/lib/salaries/from-statement'
import { teacherSeesOwnSlips } from '@/lib/salaries/settings'
import { teacherPayStatement } from '@/lib/teachers/pay-statement'
import { slipLinesFromStatement } from '@/lib/teachers/pay-statement-calc'
import { staffNames } from '@/lib/contacts/contact-log'
import { canSeeUser, type Who as PlaceWho } from '@/lib/places/server'
import { checkPermission } from '@/lib/rbac'
import { dispatchNotification } from '@/lib/notifications/dispatch'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import {
  addMonths, advancePart, creditCheck, dayBefore, dealLines, DEFAULT_PAYROLL, monthEnd, r2, settlement, sum, whyDifferent,
  type DealInput, type Facts, type Line, type PayrollSettings, type Piece,
} from './rules'

export type Who = { id: string; role: string }
export class PayrollError extends Error { constructor(public code: string, message: string, public status = 400) { super(message) } }
const num = (v: unknown) => Number(v ?? 0)
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
const LIVE = { isDeleted: false, status: { not: 'CANCELLED' }, approvalStatus: { not: 'REJECTED' } }

const KEY = 'payroll.settings'
export const payrollSettings = async (): Promise<PayrollSettings> => ({ ...DEFAULT_PAYROLL, ...(await getSetting<Partial<PayrollSettings>>(KEY, {})) })
export async function savePayrollSettings(v: PayrollSettings, userId: string, role = 'ADMIN') { await ownOnly({ id: userId, role } as Who); await setSetting(KEY, v, userId); return payrollSettings() }

// ── facts ──
const inPlaces = (placeIds: string[]) => (placeIds.length ? { campusId: { in: placeIds } } : {})
async function sessionsHeld(placeIds: string[], from: string, to: string) {
  const range = { gte: new Date(`${from}T00:00:00Z`), lt: new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000) }
  const [att, logs] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: range, studentEnrollment: { classSection: inPlaces(placeIds) } }, distinct: ['attendanceDate', 'studentEnrollmentId'], select: { attendanceDate: true, studentEnrollment: { select: { classSectionId: true } } } }),
    prisma.groupSessionLog.findMany({ where: { sessionDate: range, status: 'HELD' }, select: { classSectionId: true, sessionDate: true } }),
  ])
  const mine = placeIds.length && logs.length ? new Set((await prisma.classSection.findMany({ where: { id: { in: [...new Set(logs.map((l) => l.classSectionId))] }, ...inPlaces(placeIds) }, select: { id: true } })).map((g) => g.id)) : null
  // a session counts once, however many people marked it
  const days = new Set(att.map((a) => `${a.studentEnrollment.classSectionId}|${a.attendanceDate.toISOString().slice(0, 10)}`))
  for (const l of logs) if (!mine || mine.has(l.classSectionId)) days.add(`${l.classSectionId}|${l.sessionDate.toISOString().slice(0, 10)}`)
  return days.size
}
async function collected(placeIds: string[], from: string, to: string) {
  const gte = cairoMidnight(from), lt = cairoNextMidnight(to)
  // the place of the money = the group's place, else the child's
  const place = placeIds.length ? { OR: [{ classSection: { campusId: { in: placeIds } } }, { classSectionId: null, student: { campusId: { in: placeIds } } }] } : {}
  const [p, refunds] = await Promise.all([
    prisma.feePayment.aggregate({ where: { status: 'COMPLETED', paymentDate: { gte, lt }, invoice: place }, _sum: { amount: true } }),
    prisma.refund.findMany({ where: { status: 'APPROVED', approvedAt: { gte, lt } }, select: { amount: true, invoiceId: true } }),
  ])
  const ok = refunds.length ? new Set((await prisma.feeInvoice.findMany({ where: { id: { in: refunds.map((r) => r.invoiceId) }, ...place }, select: { id: true } })).map((i) => i.id)) : new Set<string>()
  return r2(num(p._sum.amount) - refunds.filter((r) => ok.has(r.invoiceId)).reduce((s, r) => s + num(r.amount), 0))
}
/** The new students credited to a person (his own, and his part of the shared ones). A big refund soon after = not counted. */
async function creditsOf(userId: string, from: string, to: string, refundDays: number) {
  const rows = await prisma.newStudentCredit.findMany({ where: { status: 'COUNTED', paidOn: { gte: from, lte: to }, OR: [{ userId }, { sharedWithId: userId }] } })
  if (!rows.length) return { count: 0, names: [] as string[] }
  const [refunds, invoices, students] = await Promise.all([
    prisma.refund.findMany({ where: { status: 'APPROVED', invoiceId: { in: rows.map((r) => r.invoiceId) } }, select: { invoiceId: true, amount: true, approvedAt: true } }),
    prisma.feeInvoice.findMany({ where: { id: { in: rows.map((r) => r.invoiceId) } }, select: { id: true, paidAmount: true } }),
    prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } }),
  ])
  let count = 0
  const names: string[] = []
  for (const r of rows) {
    const limit = Date.parse(`${r.paidOn}T00:00:00Z`) + (refundDays + 1) * 86_400_000
    const back = refunds.filter((x) => x.invoiceId === r.invoiceId && x.approvedAt && x.approvedAt.getTime() < limit).reduce((s, x) => s + num(x.amount), 0)
    const paid = num(invoices.find((i) => i.id === r.invoiceId)?.paidAmount)
    if (paid <= 0 || back >= paid / 2) continue // at least half of it went back = he did not really stay
    const pct = r.sharedWithId ? (r.userId === userId ? 100 - (r.sharePct ?? 0) : r.sharePct ?? 0) : 100
    if (pct <= 0) continue
    count += pct / 100
    const s = students.find((x) => x.id === r.studentId)
    names.push(`${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim() + (pct < 100 ? ` (${pct}%)` : ''))
  }
  return { count: r2(count), names }
}
const factsFor = (userId: string, s: PayrollSettings): Facts => ({ sessions: sessionsHeld, collected, students: (a, b) => creditsOf(userId, a, b, s.refundDays) })

export const cleanPieces = (v: unknown) => (Array.isArray(v) ? v : []) as Piece[]
const approvedDeals = async (userIds: string[]) => (await prisma.payDeal.findMany({ where: { userId: { in: userIds }, status: 'APPROVED' } })).map((d) => ({ ...d, pieces: cleanPieces(d.pieces) }))

// ── new students ──
/** Writes the credit of every child whose FIRST course invoice was fully paid since the first deal that counts students. Idempotent. */
export async function syncCredits() {
  const deals = await prisma.payDeal.findMany({ where: { status: 'APPROVED' }, select: { fromDate: true, pieces: true } })
  const starts = deals.filter((d) => cleanPieces(d.pieces).some((p) => p.type === 'STUDENT' || (p.type === 'TARGET' && p.metric === 'STUDENTS'))).map((d) => d.fromDate).sort()
  if (!starts.length) return 0
  const paid = await prisma.$queryRaw<{ studentId: string; invoiceId: string; at: Date }[]>`
    SELECT i.studentId, i.id AS invoiceId, MAX(p.paymentDate) AS at FROM FeeInvoice i JOIN FeePayment p ON p.invoiceId = i.id AND p.status = 'COMPLETED'
    LEFT JOIN NewStudentCredit c ON c.studentId = i.studentId
    WHERE c.id IS NULL AND i.classSectionId IS NOT NULL AND i.status = 'PAID' AND i.paidAmount > 0 GROUP BY i.id, i.studentId ORDER BY at`
  const first = new Map<string, { invoiceId: string; on: string; at: Date }>()
  for (const r of paid) if (!first.has(r.studentId)) first.set(r.studentId, { invoiceId: r.invoiceId, on: cairoToday(new Date(r.at)), at: new Date(r.at) })
  let made = 0
  for (const [studentId, f] of first) {
    if (f.on < starts[0]) continue
    const st = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, dateOfBirth: true, guardians: { select: { id: true, phoneNumber: true } } } })
    if (!st) continue
    const phones = st.guardians.map((g) => g.phoneNumber).filter((x): x is string => !!x)
    const contact = await prisma.crmContact.findFirst({ where: { OR: [{ guardianId: { in: st.guardians.map((g) => g.id) } }, ...(phones.length ? [{ phone: { in: phones } }] : [])] }, orderBy: { createdAt: 'asc' }, select: { ownerId: true } })
    const owner = contact?.ownerId ?? null
    const [same, before, own] = await Promise.all([
      prisma.student.count({ where: { id: { not: studentId }, firstName: st.firstName, lastName: st.lastName, dateOfBirth: st.dateOfBirth } }),
      // he came to sessions long before this invoice: an old child, not a new one
      prisma.enrollmentAttendanceRecord.count({ where: { studentEnrollment: { studentId }, attendanceDate: { lt: new Date(f.at.getTime() - 60 * 86_400_000) } } }),
      owner && phones.length ? ownPhone(owner, phones) : false,
    ])
    const check = creditCheck({ sameChild: same > 0, ownPhone: own, returning: before > 0 })
    try {
      await prisma.newStudentCredit.create({ data: { studentId, invoiceId: f.invoiceId, userId: owner, paidOn: f.on, status: check ? 'CHECK' : 'COUNTED', check } })
      made++
    } catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e } // another run wrote it
  }
  return made
}
const digits = (s: string) => s.replace(/\D/g, '').slice(-10)
async function ownPhone(userId: string, phones: string[]) {
  const who = { where: { userId }, select: { phoneNumber: true } }
  const mine = (await Promise.all([prisma.teacher.findFirst(who), prisma.secretary.findFirst(who), prisma.marketingStaff.findFirst(who), prisma.accountant.findFirst(who)])).map((x) => x?.phoneNumber).filter((x): x is string => !!x)
  return phones.some((p) => mine.some((m) => digits(m).length >= 9 && digits(m) === digits(p)))
}

export async function creditList(viewer: Who, ym: string) {
  await syncCredits()
  const rows = await prisma.newStudentCredit.findMany({ where: { OR: [{ paidOn: { gte: `${ym}-01`, lte: monthEnd(ym) } }, { status: 'CHECK' }] }, orderBy: { paidOn: 'desc' }, take: 300 })
  const people = new Set((await payablePeople(viewer as PlaceWho)).map((p) => p.id))
  const seen = rows.filter((r) => !r.userId || people.has(r.userId))
  const [names, students] = await Promise.all([staffNames(seen.flatMap((r) => [r.userId, r.sharedWithId]).filter((x): x is string => !!x)), prisma.student.findMany({ where: { id: { in: seen.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } })])
  return seen.map((r) => { const s = students.find((x) => x.id === r.studentId); return { ...r, student: `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim(), owner: r.userId ? names.get(r.userId) ?? '' : null, sharedWith: r.sharedWithId ? names.get(r.sharedWithId) ?? '' : null } })
}
export async function decideCredit(viewer: Who, id: string, v: { status: 'COUNTED' | 'REFUSED'; userId?: string | null; sharedWithId?: string | null; sharePct?: number | null; reason: string }) {
  await ownOnly(viewer)
  const row = await prisma.newStudentCredit.findUnique({ where: { id } })
  if (!row) throw new PayrollError('NOT_FOUND', 'Not found · مش موجود', 404)
  const userId = v.userId === undefined ? row.userId : v.userId
  for (const u of [row.userId, userId, v.sharedWithId]) if (u && !(await canSeeUser(viewer as PlaceWho, u))) throw new PayrollError('FORBIDDEN', 'Not in your places · مش في أماكنك', 403)
  // nobody decides about his own bonus
  if (viewer.role !== 'SUPER_ADMIN' && [row.userId, row.sharedWithId, userId, v.sharedWithId].includes(viewer.id)) throw new PayrollError('SELF', 'Someone else decides about your own credit · الطالب ده محسوب ليك، حد تاني يقرر', 403)
  if (v.sharedWithId && (v.sharedWithId === userId || !v.sharePct)) throw new PayrollError('BAD_SHARE', 'Choose another person and his part · اختار زميل تاني ونسبته')
  await prisma.newStudentCredit.update({ where: { id }, data: { status: v.status, userId, sharedWithId: v.sharedWithId ?? null, sharePct: v.sharedWithId ? v.sharePct : null, reason: v.reason, decidedById: viewer.id, decidedAt: new Date() } })
}

// ── deals ──
async function guard(viewer: Who, userId: string) {
  if (userId === viewer.id && viewer.role !== 'SUPER_ADMIN') throw new PayrollError('SELF', 'Not about your own pay · مش على أجرك انت', 403)
  const p = (await payablePeople(viewer as PlaceWho)).find((x) => x.id === userId)
  if (!p) throw new PayrollError('NOT_FOUND', 'Not a staff member of your places · مش موظف في أماكنك', 404)
  return p
}
export async function dealsList(viewer: Who) {
  const people = await payablePeople(viewer as PlaceWho)
  const rows = await prisma.payDeal.findMany({ where: { userId: { in: people.map((p) => p.id) }, status: { in: ['PENDING', 'APPROVED'] } }, orderBy: [{ fromDate: 'desc' }] })
  const names = await staffNames(rows.map((r) => r.createdById))
  return { people, deals: rows.map((r) => ({ id: r.id, userId: r.userId, fromDate: r.fromDate, toDate: r.toDate, pieces: cleanPieces(r.pieces), note: r.note, status: r.status, by: names.get(r.createdById) ?? '', mine: r.createdById === viewer.id })) }
}
export async function writeDeal(viewer: Who, v: DealInput) {
  const p = await guard(viewer, v.userId), s = await payrollSettings(), today = cairoToday()
  if (v.fromDate < `${addMonths(today.slice(0, 7), -s.settleMonths)}-01`) throw new PayrollError('OLD', `Not older than ${s.settleMonths} months · مش أقدم من ${s.settleMonths} شهور`)
  const partners = [...new Set(v.pieces.map((x) => x.partnerId).filter((x): x is string => !!x))]
  if (partners.length && (await prisma.partner.count({ where: { id: { in: partners } } })) !== partners.length) throw new PayrollError('BAD_PARTNER', 'Partner not found · الشريك مش موجود')
  const later = await prisma.payDeal.findFirst({ where: { userId: v.userId, status: 'APPROVED', fromDate: { gte: v.fromDate } }, select: { fromDate: true } })
  if (later) throw new PayrollError('LATER_DEAL', `He already has a deal from ${later.fromDate}: start after it · ليه اتفاق بيبدأ ${later.fromDate}: ابدأ بعده`, 409)
  const row = await prisma.payDeal.create({ data: { userId: v.userId, fromDate: v.fromDate, toDate: v.toDate ?? null, pieces: json(v.pieces), note: v.note || null, createdById: viewer.id } })
  // the owner's own word needs no second person; anybody else's waits for one
  if (viewer.role === 'SUPER_ADMIN') { await decideDeal(viewer, row.id, true); return { id: row.id, status: 'APPROVED' } }
  await tellApprovers(viewer.id, { en: `A pay deal waits for approval: ${p.name}`, ar: `اتفاق أجر مستني موافقتك: ${p.name}` }, row.id)
  return { id: row.id, status: 'PENDING' }
}
const ownOnly = async (v: Who) => (await import('@/lib/approvals/engine')).ownRightOnly(v as { id: string; role: string }, 'salaries:approve') // S2683: a stand-in pays, he does not change pay
export async function decideDeal(viewer: Who, id: string, ok: boolean) {
  await ownOnly(viewer)
  const d = await prisma.payDeal.findUnique({ where: { id } })
  if (!d) throw new PayrollError('NOT_FOUND', 'Not found · مش موجود', 404)
  await guard(viewer, d.userId)
  if (d.createdById === viewer.id && viewer.role !== 'SUPER_ADMIN' && ok) throw new PayrollError('SECOND_PERSON', 'You wrote it: another person approves it · انت اللي كتبته: حد تاني يوافق', 403)
  return withNamedLock(`tn-paydeal:${d.userId}`, async () => prisma.$transaction(async (tx) => {
    if (ok && (await tx.payDeal.count({ where: { userId: d.userId, status: 'APPROVED', fromDate: { gte: d.fromDate } } }))) throw new PayrollError('LATER_DEAL', 'He has a later deal now · بقى ليه اتفاق أحدث', 409)
    const took = await tx.payDeal.updateMany({ where: { id, status: 'PENDING' }, data: { status: ok ? 'APPROVED' : 'REJECTED', approvedById: viewer.id, approvedAt: new Date() } })
    if (took.count !== 1) throw new PayrollError('DONE', 'Already decided · اتقرر قبل كده', 409)
    // the deal before it ends the day before; its pieces are never touched
    if (ok) await tx.payDeal.updateMany({ where: { userId: d.userId, status: 'APPROVED', id: { not: id }, OR: [{ toDate: null }, { toDate: { gte: d.fromDate } }] }, data: { toDate: dayBefore(d.fromDate) } })
  }), () => { throw new PayrollError('BUSY', 'Try again · جرّب تاني', 409) })
}
/** The last day of a deal (someone leaves, or it simply ends). */
export async function endDeal(viewer: Who, id: string, toDate: string) {
  const d = await prisma.payDeal.findUnique({ where: { id } })
  if (!d || d.status !== 'APPROVED') throw new PayrollError('NOT_FOUND', 'Not found · مش موجود', 404)
  await guard(viewer, d.userId)
  if (toDate < d.fromDate) throw new PayrollError('BAD_DATE', 'Before its first day · قبل أول يوم فيه')
  // a deal is only shortened: made longer it would run beside the next one (paid twice) or be new pay nobody approved
  if (d.toDate && toDate > d.toDate) throw new PayrollError('LONGER', 'It already ended: write a new deal · الاتفاق ده خلص: اكتب اتفاق جديد', 409)
  await prisma.payDeal.update({ where: { id }, data: { toDate } })
}
/** Called when a service ends: his deal stops on the last day. */
export async function endDealsOf(userId: string, lastDay: string) {
  await prisma.payDeal.updateMany({ where: { userId, status: 'APPROVED', fromDate: { lte: lastDay }, OR: [{ toDate: null }, { toDate: { gt: lastDay } }] }, data: { toDate: lastDay } })
  await prisma.payDeal.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'CANCELLED' } })
}
async function tellApprovers(except: string, t: { en: string; ar: string }, relatedId: string) {
  await notifyUsers((await usersWithPermission('salaries', 'approve')).filter((u) => u !== except), 'PAYROLL', { title: 'Payroll', titleAr: 'المرتبات', message: t.en, messageAr: t.ar, relatedId }).catch((e) => console.error('[PAYROLL_NOTIFY]', e))
}

// ── advances and extras ──
type Sheet = { userId: string; ym: string; slipId: string; dealTotal: unknown; lines: unknown; settled: unknown; advances: unknown }
async function liveSheets(userIds: string[]): Promise<Sheet[]> {
  const rows = await prisma.paySheet.findMany({ where: { userId: { in: userIds } } })
  if (!rows.length) return []
  const alive = new Set((await prisma.salarySlip.findMany({ where: { id: { in: rows.map((r) => r.slipId) }, ...LIVE }, select: { id: true } })).map((s) => s.id))
  return rows.filter((r) => alive.has(r.slipId))
}
const paidBack = (sheets: Sheet[], id: string) => r2(sheets.flatMap((s) => (Array.isArray(s.advances) ? s.advances : []) as { id: string; amount: number }[]).filter((a) => a.id === id).reduce((t, a) => t + num(a.amount), 0))

/** What is still to be paid back by this person. */
export async function advanceLeft(userId: string): Promise<number> {
  const [rows, sheets] = await Promise.all([prisma.staffAdvance.findMany({ where: { userId, status: 'APPROVED' } }), liveSheets([userId])])
  return r2(rows.reduce((t, a) => t + Math.max(0, num(a.amount) - paidBack(sheets, a.id)), 0))
}

export async function advancesList(viewer: Who) {
  const people = await payablePeople(viewer as PlaceWho), ids = people.map((p) => p.id)
  const [rows, sheets] = await Promise.all([prisma.staffAdvance.findMany({ where: { userId: { in: ids }, status: { not: 'REJECTED' } }, orderBy: { createdAt: 'desc' }, take: 200 }), liveSheets(ids)])
  return rows.map((r) => ({ id: r.id, userId: r.userId, name: people.find((p) => p.id === r.userId)?.name ?? '', amount: num(r.amount), months: r.months, startYm: r.startYm, method: r.method, note: r.note, status: r.status, back: paidBack(sheets, r.id), mine: r.createdById === viewer.id }))
}
export async function writeAdvance(viewer: Who, v: { userId: string; amount: number; months: number; startYm: string; method: string; note?: string | null }) {
  const p = await guard(viewer, v.userId)
  const { isActivePaymentMethod } = await import('@/lib/fees/payment-settings')
  if (!(await isActivePaymentMethod(v.method))) throw new PayrollError('BAD_METHOD', 'Choose how it is paid · اختار طريقة الدفع')
  if (v.startYm < cairoToday().slice(0, 7)) throw new PayrollError('BAD_MONTH', 'Take it back from this month on · الخصم يبدأ من الشهر ده أو بعده')
  const row = await prisma.staffAdvance.create({ data: { ...v, note: v.note || null, createdById: viewer.id } })
  if (viewer.role === 'SUPER_ADMIN') { await decideAdvance(viewer, row.id, true); return { id: row.id, status: 'APPROVED' } }
  await tellApprovers(viewer.id, { en: `An advance waits for approval: ${p.name}, ${v.amount}`, ar: `سلفة مستنية موافقتك: ${p.name}، ${v.amount} ج.م` }, row.id)
  return { id: row.id, status: 'PENDING' }
}
/** Approved = handed over: it leaves the cash box of its payment method. */
export async function decideAdvance(viewer: Who, id: string, ok: boolean) {
  const a = await prisma.staffAdvance.findUnique({ where: { id } })
  if (!a) throw new PayrollError('NOT_FOUND', 'Not found · مش موجود', 404)
  await guard(viewer, a.userId)
  if (a.createdById === viewer.id && viewer.role !== 'SUPER_ADMIN' && ok) throw new PayrollError('SECOND_PERSON', 'You wrote it: another person approves it · انت اللي كتبتها: حد تاني يوافق', 403)
  if (a.status === 'PENDING') await (await import('@/lib/approvals/engine')).decisionGate(viewer as { id: string; role: string }, { power: 'salaries:approve', kind: 'PAYROLL', amount: ok ? Number(a.amount) : 0, entityType: 'StaffAdvance', entityId: id })
  const took = await prisma.staffAdvance.updateMany({ where: { id, status: 'PENDING' }, data: { status: ok ? 'APPROVED' : 'REJECTED', approvedById: viewer.id, approvedAt: new Date() } })
  if (took.count !== 1) throw new PayrollError('DONE', 'Already decided · اتقرر قبل كده', 409)
}
export async function writeExtra(viewer: Who, v: { userId: string; ym: string; amount: number; reason: string }) {
  await guard(viewer, v.userId)
  if ((await liveSheets([v.userId])).some((s) => s.ym >= v.ym) || (await slipForMonth(v.userId, v.ym))) throw new PayrollError('PAID', 'That month is already paid: write it on the next one · الشهر ده اتصرف: اكتبها على الشهر اللي بعده', 409)
  return prisma.payExtra.create({ data: { ...v, createdById: viewer.id }, select: { id: true } })
}
export async function deleteExtra(viewer: Who, id: string) {
  const x = await prisma.payExtra.findUnique({ where: { id } })
  if (!x) throw new PayrollError('NOT_FOUND', 'Not found · مش موجود', 404)
  await guard(viewer, x.userId)
  if (await slipForMonth(x.userId, x.ym)) throw new PayrollError('PAID', 'That month is already paid · الشهر ده اتصرف', 409)
  await prisma.payExtra.delete({ where: { id } })
}

// ── the sheet ──
export interface SheetRow {
  userId: string; name: string; role: string; designation: string | null; left: boolean; me: boolean
  /** READY = can be paid; WAITING = a slip written by hand waits; PAID; NEGATIVE = he owes more than he earned; EMPTY = nothing this month; NO_DEAL = nobody wrote his pay */
  state: 'READY' | 'WAITING' | 'PAID' | 'NEGATIVE' | 'EMPTY' | 'NO_DEAL'
  lines: Line[]; add: number; ded: number; net: number
  last: number | null; why: { en: string; ar: string; diff: number }[]
  partner: number; slip: StatementSlip | null; extras: { id: string; amount: number; reason: string }[]
}
type Counted = SheetRow & { dealTotal: number; settled: { ym: string; amount: number }[]; advances: { id: string; amount: number }[] }

async function countPerson(p: Payable, ym: string, s: PayrollSettings, ctx: { deals: Awaited<ReturnType<typeof approvedDeals>>; sheets: Sheet[]; viewer: string }): Promise<Counted> {
  const deals = ctx.deals.filter((d) => d.userId === p.id), sheets = ctx.sheets.filter((x) => x.userId === p.id), facts = factsFor(p.id, s)
  const [slip, prevSlip, extras, advances] = await Promise.all([
    slipForMonth(p.id, ym), slipForMonth(p.id, addMonths(ym, -1)),
    prisma.payExtra.findMany({ where: { userId: p.id, ym }, orderBy: { createdAt: 'asc' }, select: { id: true, amount: true, reason: true } }),
    prisma.staffAdvance.findMany({ where: { userId: p.id, status: 'APPROVED' }, orderBy: { createdAt: 'asc' } }),
  ])
  const own = sheets.find((x) => x.ym === ym && x.slipId === slip?.id)
  const base = { userId: p.id, name: p.name, role: p.role, designation: p.designation, left: p.left, me: p.id === ctx.viewer, slip, last: prevSlip && prevSlip.approvalStatus !== 'REJECTED' ? prevSlip.net : null, extras: extras.map((e) => ({ ...e, amount: num(e.amount) })), settled: [] as { ym: string; amount: number }[], advances: [] as { id: string; amount: number }[] }
  const before = (sheets.find((x) => x.ym === addMonths(ym, -1))?.lines ?? null) as Line[] | null
  const finish = (lines: Line[], state: SheetRow['state'], dealTotal: number, more: Partial<Counted> = {}): Counted => {
    const add = sum(lines.filter((l) => l.amount > 0)), ded = -sum(lines.filter((l) => l.amount < 0))
    return { ...base, ...more, lines, add, ded, net: r2(add - ded), state, dealTotal, why: before ? whyDifferent(lines, before).slice(0, 4) : [], partner: sum(lines.filter((l) => l.partnerId)) }
  }
  if (own) return finish(own.lines as Line[], slip!.status === 'PAID' ? 'PAID' : 'WAITING', num(own.dealTotal))
  if (slip && slip.approvalStatus !== 'REJECTED') return { ...finish([], slip.status === 'PAID' ? 'PAID' : 'WAITING', 0), net: slip.net, add: slip.net }

  const mine = await dealLines(deals, ym, facts), dealTotal = sum(mine)
  const lines: Line[] = [...mine]
  if (p.teacherId) {
    const st = await teacherPayStatement(p.teacherId, ym)
    if (st) for (const l of slipLinesFromStatement(st.groups, st.general)) lines.push({ key: `GROUPS:${l.label}`, en: l.label, ar: l.label, amount: l.isDeduction ? -l.value : l.value })
  }
  for (const e of extras) lines.push({ key: `EXTRA:${e.id}`, en: e.reason, ar: e.reason, amount: num(e.amount) })
  // what changed in the months already paid
  const settled: Counted['settled'] = []
  for (const x of sheets.filter((x) => x.ym < ym && x.ym >= addMonths(ym, -s.settleMonths))) {
    const again = sum(await dealLines(deals, x.ym, facts))
    const done = r2(sheets.flatMap((y) => (Array.isArray(y.settled) ? y.settled : []) as { ym: string; amount: number }[]).filter((y) => y.ym === x.ym).reduce((t, y) => t + num(y.amount), 0))
    const d = settlement(again, num(x.dealTotal), done)
    if (d) { settled.push({ ym: x.ym, amount: d }); lines.push({ key: `SETTLE:${x.ym}`, en: `Difference of ${x.ym}`, ar: `فرق شهر ${x.ym}`, amount: d }) }
  }
  const parts: Counted['advances'] = []
  let room = sum(lines)
  for (const a of advances) {
    const part = advancePart({ amount: num(a.amount), months: a.months, startYm: a.startYm, paid: paidBack(sheets, a.id) }, ym, room, p.left)
    if (part <= 0) continue
    room = r2(room - part)
    parts.push({ id: a.id, amount: part })
    lines.push({ key: `ADVANCE:${a.id}`, en: `Advance: part of ${num(a.amount).toLocaleString('en-US')}`, ar: `سلفة: جزء من ${num(a.amount).toLocaleString('en-US')}`, amount: -part })
  }
  const total = sum(lines)
  const state = !lines.length ? (deals.length || p.teacherId ? 'EMPTY' : 'NO_DEAL') : total < 0 ? 'NEGATIVE' : lines.some((l) => l.amount > 0) ? 'READY' : 'EMPTY'
  return finish(lines, state, dealTotal, { settled, advances: parts })
}

async function countSheet(viewer: Who, ym: string, only?: string[]): Promise<Counted[]> {
  await syncCredits()
  const people = (await payablePeople(viewer as PlaceWho)).filter((p) => !only || only.includes(p.id)), ids = people.map((p) => p.id)
  const [s, deals, sheets] = await Promise.all([payrollSettings(), approvedDeals(ids), liveSheets(ids)])
  const out: Counted[] = []
  for (const p of people) out.push(await countPerson(p, ym, s, { deals, sheets, viewer: viewer.id }))
  return out.filter((r) => !(r.left && (r.state === 'NO_DEAL' || r.state === 'EMPTY')))
}
const clean = ({ dealTotal: _d, settled: _s, advances: _a, ...r }: Counted): SheetRow => r
export async function paySheet(viewer: Who, ym: string) {
  const rows = (await countSheet(viewer, ym)).map(clean), t = (f: (r: SheetRow) => boolean) => r2(rows.filter(f).reduce((s, r) => s + r.net, 0))
  return { ym, open: ym >= cairoToday().slice(0, 7), rows, totals: { ready: t((r) => r.state === 'READY'), paid: t((r) => r.state === 'PAID'), partner: r2(rows.reduce((s, r) => s + r.partner, 0)), last: r2(rows.reduce((s, r) => s + (r.last ?? 0), 0)) } }
}

/** «Approve and pay»: the people chosen, at the numbers the person saw (a number that moved since then stops that person only). */
export async function payMonth(viewer: Who, ym: string, wanted: { userId: string; net: number }[], method: string) {
  if (!checkPermission(viewer.role as never, 'salaries', 'approve')) throw new PayrollError('FORBIDDEN', 'You cannot approve salaries · مالكش صلاحية تعتمد المرتبات', 403)
  const now = cairoToday().slice(0, 7), done: { userId: string; net: number; slipId: string }[] = [], left: { userId: string; why: string }[] = []
  const run = async () => {
    const rows = await countSheet(viewer, ym, wanted.map((w) => w.userId)), see = await teacherSeesOwnSlips()
    for (const w of wanted) {
      const r = rows.find((x) => x.userId === w.userId), skip = (why: string) => { left.push({ userId: w.userId, why }) }
      if (!r) { skip('Not found · مش موجود'); continue }
      if (ym > now || (ym === now && !r.left)) { skip('The month is not finished yet · الشهر لسه مخلصش'); continue }
      if (r.me && viewer.role !== 'SUPER_ADMIN') { skip('Your own salary is approved by someone else · مرتبك بيوافق عليه حد تاني'); continue }
      if (r.state !== 'READY') { skip(r.state === 'PAID' || r.state === 'WAITING' ? 'Already has a slip · ليه قسيمة قبل كده' : 'Nothing to pay · مفيش أجر يتصرف'); continue }
      if (Math.abs(r.net - w.net) >= 0.01) { skip(`The number changed: ${r.net} · الرقم اتغير: ${r.net}`); continue }
      const slipId = await makeSlip(viewer, r, ym, method)
      done.push({ userId: r.userId, net: r.net, slipId })
      if (r.role === 'TEACHER' && !see) continue
      const text = slipMonthText(ym)
      await dispatchNotification({ userId: r.userId, title: 'Salary paid', titleAr: 'مرتبك اتصرف', type: 'SALARY_SLIP_ISSUED', relatedId: slipId, message: `Your salary for ${text}: EGP ${r.net.toLocaleString('en-US')}.`, messageAr: `مرتبك عن ${ym}: ${r.net.toLocaleString('en-US')} ج.م.` }).catch((e) => console.error('[PAYROLL_PAID]', e))
    }
    return true
  }
  // one payroll at a time, whatever the month: a difference or an advance part is never taken in two months at once
  await withNamedLock('tn-payroll', run, () => { throw new PayrollError('BUSY', 'Someone is paying salaries right now · حد بيصرف مرتبات دلوقتي', 409) })
  return { done, left }
}

async function makeSlip(viewer: Who, r: Counted, ym: string, method: string) {
  const fixed = r2(r.lines.filter((l) => l.key === 'FIXED:').reduce((s, l) => s + l.amount, 0))
  const rest = r.lines.filter((l) => l.key !== 'FIXED:').map((l) => ({ label: (l.en === l.ar ? l.ar : `${l.ar} · ${l.en}`).slice(0, 160), value: Math.abs(l.amount), isDeduction: l.amount < 0 }))
  const from = new Date(`${ym}-01T00:00:00Z`)
  const u = await prisma.user.findUnique({ where: { id: r.userId }, select: { role: true, teacher: { select: { employeeId: true, designation: true } } } })
  const partners = new Map<string, number>()
  for (const l of r.lines) if (l.partnerId) partners.set(l.partnerId, r2((partners.get(l.partnerId) ?? 0) + l.amount))
  return prisma.$transaction(async (tx) => {
    const s = await tx.salarySlip.create({
      data: {
        employeeId: r.userId, employeeName: r.name, employeeRole: (u?.role ?? r.role) as never, employeeNumber: u?.teacher?.employeeId ?? null, designation: r.designation ?? u?.teacher?.designation ?? null,
        month: slipMonthText(ym), salaryPeriodStart: from, salaryPeriodEnd: new Date(`${monthEnd(ym)}T00:00:00Z`),
        basicSalary: fixed, overtimeAmount: 0, lunchDues: 0, totalAdditions: r.add, totalDeductions: r.ded, netSalary: r.net, advancePart: sum(r.advances),
        paymentSource: method, customFields: json(rest), notes: `From the payroll ${ym} · من كشف المرتبات ${ym}`,
        // the numbers come from the approved deals (the system wrote them), so one approval is the second person
        generatedBy: viewer.id, issuedById: 'SYSTEM', issuedAsRole: 'SYSTEM', approvedById: viewer.id, approvedAsRole: viewer.role, approvalStatus: 'APPROVED', status: 'PAID', paymentDate: new Date(),
      },
    })
    const auth = await tx.salaryAuthorization.create({ data: { salarySlipId: s.id, issuerId: 'SYSTEM', approverId: viewer.id, issuerRole: 'SYSTEM', approverRole: viewer.role, status: 'APPROVED', reason: 'Payroll' } })
    await tx.salarySlip.update({ where: { id: s.id }, data: { paymentReference: `AUTH-${auth.id.slice(0, 8).toUpperCase()}` } })
    await tx.paySheet.create({ data: { userId: r.userId, ym, slipId: s.id, dealTotal: r.dealTotal, lines: json(r.lines), settled: json(r.settled), advances: json(r.advances) } })
    for (const [partnerId, amount] of partners) if (amount) await tx.partnerStaffCost.create({ data: { partnerId, userId: r.userId, name: r.name.slice(0, 120), ym, amount, slipId: s.id } })
    return s.id
  })
}

// ── the partner's part of a salary goes on his next statement, once (like the extras: lib/partners/addons.ts) ──
export async function statementStaff(partnerId: string, to: string, statementId: string | null) {
  const rows = await prisma.partnerStaffCost.findMany({ where: { partnerId, ym: { lte: to.slice(0, 7) }, OR: [{ statementId: null }, ...(statementId ? [{ statementId }] : [])] }, orderBy: { ym: 'asc' } })
  const alive = rows.length ? new Set((await prisma.salarySlip.findMany({ where: { id: { in: rows.map((r) => r.slipId) }, ...LIVE }, select: { id: true } })).map((s) => s.id)) : new Set<string>()
  const live = rows.filter((r) => alive.has(r.slipId))
  const lines = live.map((r) => ({ label: `Staff: ${r.name} (${r.ym})`, labelAr: `موظف: ${r.name} (${r.ym})`, quantity: 1, rate: num(r.amount), amount: num(r.amount), payer: 'PARTNER' as const }))
  return { ids: live.map((r) => r.id), lines, balance: sum(lines) }
}
export async function claimStaff(ids: string[], statementId: string) {
  if (!ids.length) return 0
  await prisma.partnerStaffCost.updateMany({ where: { id: { in: ids }, statementId: null }, data: { statementId } })
  return prisma.partnerStaffCost.count({ where: { id: { in: ids }, statementId } })
}

// ── today ──
export async function payrollReady(viewer: Who) {
  const ym = addMonths(cairoToday().slice(0, 7), -1)
  return (await countSheet(viewer, ym)).filter((r) => r.state === 'READY' && !(r.me && viewer.role !== 'SUPER_ADMIN')).length
}
export async function payrollToDecide(viewer: Who) {
  const ids = (await payablePeople(viewer as PlaceWho)).map((p) => p.id).filter((id) => id !== viewer.id || viewer.role === 'SUPER_ADMIN')
  const mine = viewer.role === 'SUPER_ADMIN' ? {} : { createdById: { not: viewer.id } }
  const [d, a, c] = await Promise.all([prisma.payDeal.count({ where: { userId: { in: ids }, status: 'PENDING', ...mine } }), prisma.staffAdvance.count({ where: { userId: { in: ids }, status: 'PENDING', ...mine } }), prisma.newStudentCredit.count({ where: { status: 'CHECK', userId: { in: ids } } })])
  return d + a + c
}

/** S2729: what one more student leaves after the partner's part and the instructor, from the last finished month. */
export async function marginPerStudent() {
  const { monthProfit } = await import('@/lib/profit/engine')
  const ym = addMonths(cairoToday().slice(0, 7), -1), mp = await monthProfit(ym).catch(() => null)
  if (!mp) return { ym, margin: null, students: 0 }
  const res = new Map<string, (typeof mp.results)[number]>(mp.results.map((r) => [r.key, r]))
  let left = 0, students = 0
  for (const u of mp.units.filter((x) => x.students > 0 && x.income > 0)) {
    const cost = (res.get(u.key)?.lines ?? []).filter((l) => l.kind === 'TEACHER' || l.kind === 'PARTNER' || l.kind === 'DIRECT').reduce((s, l) => s + l.amount, 0)
    left += u.income - cost; students += u.students
  }
  return { ym, margin: students ? r2(left / students) : null, students }
}
