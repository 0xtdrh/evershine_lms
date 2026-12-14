/**
 * The lessons lock for an unpaid platform fee (owner 14/12, S960–S963) — ONE place that answers «are this student's
 * lessons closed, why, how much opens them, and until when did staff open them». Used by the lessons / quizzes /
 * homework lists, every lesson door (studentLessonAccess), the overdue popup and the daily warning.
 * Server-only. Pure rules in ./rules.ts (lockState, lockSpares).
 */
import { prisma } from '@/lib/prisma'
import { payFromWallet, walletBalance } from '@/lib/refunds/engine'
import { notifyFamilies } from '@/lib/notifications/events'
import { FeeError, getFeesSettings } from './engine'
import { daysUntil, GRACE_DAYS, isUnpaid, LOCK_WARN_DAYS, lockAt, lockedSpans, lockSpares, lockState, RECORDED_ALL, type LockSpan } from './rules'

const num = (v: unknown) => Number(v ?? 0)
const r2 = (n: number) => Math.round(n * 100) / 100

/** Unpaid «lock the platform» charges of these students, with their invoices. */
async function lockCharges(where: { studentId?: string | { in: string[] } }) {
  const charges = await prisma.studentFeeCharge.findMany({ where: { ...where, onUnpaid: 'LOCK_LMS' } })
  if (!charges.length) return []
  const inv = new Map((await prisma.feeInvoice.findMany({
    where: { id: { in: charges.map((c) => c.invoiceId) }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } },
    select: { id: true, status: true, dueDate: true, totalAmount: true, paidAmount: true, proofStatus: true },
  })).map((i) => [i.id, { ...i, totalAmount: num(i.totalAmount), paidAmount: num(i.paidAmount) }]))
  return charges.flatMap((c) => { const invoice = inv.get(c.invoiceId); return invoice && isUnpaid(invoice) ? [{ ...c, invoice }] : [] })
}
type LockCharge = Awaited<ReturnType<typeof lockCharges>>[number]

/** Is this fee switched off for recorded courses (S962)? Then it never closes a recorded course either. */
async function recordedExempt(charges: { feeTypeId: string }[]) {
  const rules = await prisma.feeRule.findMany({ where: { feeTypeId: { in: charges.map((c) => c.feeTypeId) }, scopeType: 'RECORDED', scopeId: RECORDED_ALL, mode: 'EXEMPT' }, select: { feeTypeId: true } })
  const ids = new Set(rules.map((r) => r.feeTypeId))
  return charges.every((c) => ids.has(c.feeTypeId))
}

export interface LockGroup { id: string; kind?: string | null; status: string; levelId: string | null }

/** The course is over for this student: the group ended and no running group of the same level has them. */
async function isFinished(studentId: string, g: LockGroup) {
  if (g.status === 'ACTIVE') return false
  return !(await prisma.studentEnrollment.count({ where: { studentId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] }, classSection: { levelId: g.levelId, status: 'ACTIVE' } } }))
}

/** The lock of one student + which of their groups it closes. null = nothing unpaid that closes lessons. */
export async function lessonLock(studentId: string, now = new Date()) {
  const charges = await lockCharges({ studentId })
  const st = lockState(charges, now)
  if (!st) return null
  const [settings, exempt] = await Promise.all([getFeesSettings(), recordedExempt(st.due)])
  return {
    ...st,
    /** true = this group's lessons are closed now (or will close, when the state is SOON) */
    covers: async (g: LockGroup) => !lockSpares({ kind: g.kind, finished: await isFinished(studentId, g) }, { keepFinishedOpen: settings.keepFinishedOpen, recordedExempt: exempt }),
  }
}

/** Are the lessons of this group closed for this student right now? (every lesson door asks this) */
export async function lessonsClosed(studentId: string, g: LockGroup): Promise<boolean> {
  const l = await lessonLock(studentId)
  return l?.state === 'LOCKED' && (await l.covers(g))
}

/** Ids of the student's groups whose lessons are closed right now (for the lists). */
export async function closedGroups(studentId: string, groups: LockGroup[]): Promise<Set<string>> {
  const l = await lessonLock(studentId)
  const out = new Set<string>()
  if (l?.state === 'LOCKED') for (const g of groups) if (await l.covers(g)) out.add(g.id)
  return out
}

/** Wallet money free to spend: money waiting for a withdrawal the parent asked for stays in the wallet. */
export async function usableWallet(studentId: string): Promise<number> {
  const out = num((await prisma.walletWithdrawal.aggregate({ where: { studentId, status: 'PENDING' }, _sum: { amount: true } }))._sum.amount)
  return r2(Math.max(0, (await walletBalance(studentId)) - out))
}

/** The student's groups whose lessons this lock can close (used to know whether anything closes at all). */
const lessonGroups = async (studentId: string): Promise<LockGroup[]> => (await prisma.studentEnrollment.findMany({
  where: { studentId, status: { in: ['ACTIVE', 'PROMOTED', 'RETAINED', 'GRADUATED'] }, classSection: { levelId: { not: null } } },
  select: { classSection: { select: { id: true, kind: true, status: true, levelId: true } } },
})).map((e) => e.classSection)

export interface LockCard {
  state: 'LOCKED' | 'SOON'
  /** when the lessons close / closed (ISO) */
  at: string
  daysLeft: number
  nameEn: string
  nameAr: string
  /** staff opened the lessons until `at` (the «open for a week» days) */
  grace: boolean
  /** money — null when this viewer may not see the child's money */
  money: { amount: number; invoiceId: string; invoices: number; wallet: number; checking: boolean } | null
}

/** What the family sees: one card with the amount, the day and what to pay. null = no card (nothing closes). */
export async function lockCard(studentId: string, seesMoney: boolean): Promise<LockCard | null> {
  const l = await lessonLock(studentId)
  if (!l) return null
  let any = false
  for (const g of await lessonGroups(studentId)) if (await l.covers(g)) { any = true; break }
  if (!any) return null
  const type = await prisma.feeType.findUnique({ where: { id: l.due[0].feeTypeId }, select: { nameEn: true, nameAr: true } })
  const invoices = [...new Map(l.due.map((c) => [c.invoiceId, c.invoice])).values()].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
  let money: LockCard['money'] = null
  if (seesMoney) {
    const pending = num((await prisma.walletTopUp.aggregate({ where: { studentId, status: 'PENDING' }, _sum: { amount: true } }))._sum.amount)
    const amount = r2(invoices.reduce((s, i) => s + i.totalAmount - i.paidAmount, 0))
    const wallet = await usableWallet(studentId)
    // «we are checking your receipt» only when that receipt is enough — a smaller one still leaves something to pay
    money = { amount, invoiceId: invoices[0].id, invoices: invoices.length, wallet, checking: (pending > 0 && pending + wallet + 0.001 >= amount) || invoices.every((i) => i.proofStatus === 'PENDING') }
  }
  return {
    state: l.state, at: l.lockAt.toISOString(), daysLeft: daysUntil(l.lockAt.getTime()), nameEn: type?.nameEn ?? 'Platform fee', nameAr: type?.nameAr ?? 'رسوم المنصة',
    grace: l.state === 'SOON' && l.due.some((c) => !!c.graceUntil && lockAt(c) === c.graceUntil.getTime()), money,
  }
}

/**
 * Staff open the lessons for a week although the fee is unpaid (S963). Once per fee for the front desk; again only for
 * who may change invoices (manager / accounts). The family is told until when.
 */
export async function giveGrace(user: { id: string }, studentId: string, reason: string, mayRepeat: boolean): Promise<{ until: Date }> {
  const charges = (await lockCharges({ studentId })).filter((c) => daysUntil(lockAt(c)) <= GRACE_DAYS)
  if (!charges.length) throw new FeeError('The lessons are not locked and will not lock this week · الدروس مش مقفولة ومش هتقفل الأسبوع ده')
  if (!mayRepeat && charges.some((c) => c.graceCount > 0)) throw new FeeError('Opened once already for this fee — a manager or accounts can open it again · اتفتحت قبل كده لنفس الرسوم — المدير أو الحسابات يقدروا يفتحوها تاني')
  const until = new Date(Date.now() + GRACE_DAYS * 86_400_000)
  await prisma.studentFeeCharge.updateMany({ where: { id: { in: charges.map((c) => c.id) } }, data: { graceUntil: until, graceReason: reason.slice(0, 300), graceById: user.id, graceCount: { increment: 1 } } })
  await prisma.auditLog.create({ data: { userId: user.id, action: 'UPDATE', entityType: 'StudentFeeCharge', entityId: charges[0].id, changes: { studentId, graceUntil: until.toISOString(), reason: reason.slice(0, 300) } } }).catch((e) => console.error('[FEE_GRACE_LOG]', e))
  await notifyFamilies([studentId], 'LESSONS_LOCK', (s) => ({
    title: `${s.firstName}'s lessons are open until ${dayEn(until)}`, titleAr: `دروس ${s.firstName} مفتوحة لحد ${dayAr(until)}`,
    message: 'We opened them for a week. Pay the platform fee before that day so they stay open.', messageAr: 'فتحناها أسبوع. ادفع رسوم المنصة قبل اليوم ده علشان تفضل مفتوحة.',
    relatedId: charges[0].invoiceId,
  }), { includeStudent: false })
  return { until }
}

const dayAr = (d: Date) => d.toLocaleDateString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })
const dayEn = (d: Date) => d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })

/** Pure text of the warning (3 days / 1 day before). */
export function lockSoonText(firstName: string, days: number, at: Date, left: number, checking: boolean) {
  const when = days <= 1 ? ['tomorrow', 'بكرة'] : [`in ${days} days`, `بعد ${days} أيام`]
  return {
    title: `${firstName}'s lessons close ${when[0]}`, titleAr: `دروس ${firstName} هتقفل ${when[1]}`,
    message: checking ? `Your receipt is being checked (${left} EGP) — nothing else is needed.` : `The platform fee (${left} EGP) is not paid. Pay it before ${dayEn(at)} and the lessons stay open.`,
    messageAr: checking ? `إيصالك بيتراجع (${left} ج.م) — مش مطلوب منك حاجة.` : `رسوم المنصة (${left} ج.م) لسه مااتدفعتش. ادفعها قبل ${dayAr(at)} والدروس تفضل مفتوحة.`,
  }
}

/** Daily: the family is warned 3 days and 1 day before the lessons close (once a day at most, again after a grace week). */
export async function lockWarningsJob(now = new Date()) {
  const all = (await lockCharges({})).filter((c) => (LOCK_WARN_DAYS as readonly number[]).includes(daysUntil(lockAt(c), now)))
  const byStudent = new Map<string, LockCharge[]>()
  for (const c of all) byStudent.set(c.studentId, [...(byStudent.get(c.studentId) ?? []), c])
  let sent = 0
  for (const [studentId, list] of byStudent) {
    const invoiceId = list[0].invoiceId
    if (await prisma.notification.count({ where: { type: 'LESSONS_LOCK', relatedId: invoiceId, createdAt: { gte: new Date(now.getTime() - 20 * 3_600_000) } } })) continue
    const card = await lockCard(studentId, true)
    if (card?.state !== 'SOON') continue // closed already, or only finished / exempt courses: nothing would close
    const left = r2([...new Map(list.map((c) => [c.invoiceId, c.invoice.totalAmount - c.invoice.paidAmount])).values()].reduce((s, n) => s + n, 0))
    const at = new Date(lockAt(list[0]))
    sent += await notifyFamilies([studentId], 'LESSONS_LOCK', (s) => ({ ...lockSoonText(s.firstName, daysUntil(at.getTime(), now), at, left, !!card.money?.checking), relatedId: invoiceId }))
  }
  return { checked: all.length, sent }
}

/** Invoices that close lessons when unpaid: their own warning replaces the ordinary «due in two days» reminder. */
export async function lockInvoiceIds(invoiceIds: string[]): Promise<Set<string>> {
  return new Set((await prisma.studentFeeCharge.findMany({ where: { invoiceId: { in: invoiceIds }, onUnpaid: 'LOCK_LMS' }, select: { invoiceId: true } })).map((c) => c.invoiceId))
}

/** S965: the fee that closed the lessons is paid → the family and the student hear that they are open again. Never breaks a payment. */
export async function announceReopened(invoiceId: string, now = new Date()) {
  try {
    const charges = await prisma.studentFeeCharge.findMany({ where: { invoiceId, onUnpaid: 'LOCK_LMS' } })
    if (!charges.length) return
    const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { status: true, dueDate: true, studentId: true } })
    if (inv?.status !== 'PAID' || Math.max(inv.dueDate.getTime(), ...charges.map((c) => c.graceUntil?.getTime() ?? 0)) >= now.getTime()) return // it was never closed
    if ((await lessonLock(inv.studentId, now))?.state === 'LOCKED') return // another fee still closes them
    const settings = await getFeesSettings()
    const exempt = await recordedExempt(charges.map((c) => ({ feeTypeId: c.feeTypeId })))
    let closedSomething = false
    for (const g of await lessonGroups(inv.studentId)) if (!lockSpares({ kind: g.kind, finished: await isFinished(inv.studentId, g) }, { keepFinishedOpen: settings.keepFinishedOpen, recordedExempt: exempt })) { closedSomething = true; break }
    if (!closedSomething) return
    await notifyFamilies([inv.studentId], 'LESSONS_OPEN', (s) => ({
      title: `${s.firstName}'s lessons are open again`, titleAr: `دروس ${s.firstName} اتفتحت تاني`,
      message: 'Thank you, the platform fee is paid. The lessons, homework and quizzes are open — continue from where you stopped.', messageAr: 'شكرًا، رسوم المنصة اتدفعت. الدروس والواجبات والكويزات مفتوحة — كمّل من مكان ما وقفت.',
      relatedId: inv.studentId,
    }), { includeStudent: true })
  } catch (e) { console.error('[LESSONS_REOPENED]', e) }
}

/** S968: when this student's lessons of this group were closed (empty for nearly everybody: one small query). */
export async function lockedSpansOf(studentId: string, g: LockGroup, now = new Date()): Promise<LockSpan[]> {
  const charges = await prisma.studentFeeCharge.findMany({ where: { studentId, onUnpaid: 'LOCK_LMS' } })
  if (!charges.length) return []
  const inv = new Map((await prisma.feeInvoice.findMany({
    where: { id: { in: charges.map((c) => c.invoiceId) }, status: { not: 'CANCELLED' }, dueDate: { lt: now } },
    select: { id: true, status: true, dueDate: true, payments: { where: { status: 'COMPLETED' }, select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 } },
  })).map((i) => [i.id, i]))
  const late = charges.filter((c) => inv.has(c.invoiceId))
  if (!late.length) return []
  const [settings, exempt] = await Promise.all([getFeesSettings(), recordedExempt(late)])
  if (lockSpares({ kind: g.kind, finished: await isFinished(studentId, g) }, { keepFinishedOpen: settings.keepFinishedOpen, recordedExempt: exempt })) return []
  return late.flatMap((c) => { const i = inv.get(c.invoiceId)!; return lockedSpans({ dueDate: i.dueDate, graceUntil: c.graceUntil, paidAt: i.status === 'PAID' ? i.payments[0]?.createdAt ?? i.dueDate : null }, now) })
}

/** The unpaid invoices behind a student's lock, the oldest first (what opens the lessons). */
export async function lockInvoices(studentId: string): Promise<{ id: string; left: number; issuedBy: string }[]> {
  const st = lockState(await lockCharges({ studentId }))
  if (!st) return []
  const ids = [...new Set(st.due.map((c) => c.invoiceId))]
  return (await prisma.feeInvoice.findMany({ where: { id: { in: ids } }, select: { id: true, totalAmount: true, paidAmount: true, issuedBy: true }, orderBy: { dueDate: 'asc' } }))
    .map((i) => ({ id: i.id, left: r2(num(i.totalAmount) - num(i.paidAmount)), issuedBy: i.issuedBy }))
}

/** Pays everything behind the lock from the student's own wallet — all of it or nothing. */
export async function payLockFromWallet(studentId: string, userId: string | null, remarks: string): Promise<number> {
  const list = await lockInvoices(studentId)
  const total = r2(list.reduce((s, i) => s + i.left, 0))
  if (!(total > 0) || (await usableWallet(studentId)) + 0.001 < total) return 0
  let paid = 0
  for (const i of list) {
    const r = await payFromWallet(i.id, userId ?? i.issuedBy, i.left, { remarks, allowPartial: true })
    if (!('payment' in r)) break
    paid = r2(paid + r.amount)
  }
  return paid
}

/** S971 (a switch, off at first): one day before the lessons close, a wallet that covers the fee pays it. */
export async function walletBeforeLockJob(now = new Date()) {
  if (!(await getFeesSettings()).walletBeforeLock) return { off: true }
  const ids = [...new Set((await lockCharges({})).filter((c) => daysUntil(lockAt(c), now) <= 1).map((c) => c.studentId))]
  let paid = 0
  for (const id of ids) {
    const amount = await payLockFromWallet(id, null, 'Platform fee paid from the wallet before the lessons close').catch((e) => { console.error('[WALLET_BEFORE_LOCK]', id, e); return 0 })
    if (!amount) continue
    paid++
    await notifyFamilies([id], 'WALLET_PAYMENT', (s) => ({
      title: `${amount} EGP paid from ${s.firstName}'s wallet`, titleAr: `اتدفع ${amount} ج.م من محفظة ${s.firstName}`,
      message: 'The platform fee was paid from the wallet so the lessons stay open.', messageAr: 'رسوم المنصة اتدفعت من المحفظة علشان الدروس تفضل مفتوحة.', relatedId: null,
    }), { includeStudent: false })
  }
  return { checked: ids.length, paid }
}
