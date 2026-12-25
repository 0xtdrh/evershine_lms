/**
 * N3 engine (docs/design-N3.md): selling Nova Daily outside the courses. Settings `daily.sales` (off; prices 0 = not sold).
 * A parent starts the free trial (once per child) or buys a plan → a normal invoice (TN-INV, FeeItem line, no group) that is paid
 * through the usual money path (wallet / receipt / online); the period turns ACTIVE when the invoice is paid (lazy sync, S1949).
 * A family child that is not a student yet becomes one through the booking path (studentFor, online, the main branch).
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { createWithInvoiceNumber } from '@/lib/fees/challan-number'
import { invoiceDueDate, paymentAccountsSnapshot } from '@/lib/fees/payment-settings'
import { invoicePaid } from '@/lib/bookings/rules'
import { cleanSales, nextPeriod, PLAN_NAMES, priceFor, subState, trialPeriod, type PlanKey, type SalesSettings } from './sales-rules'

export const salesSettings = async () => cleanSales(await getSetting('daily.sales', {}))
export async function saveSalesSettings(v: unknown, userId: string) { const s = cleanSales(v); await setSetting('daily.sales', s, userId); return s }

export class SalesError extends Error { constructor(public code: string, msg: string, public status = 409) { super(msg) } }

/** WAITING periods whose invoice got paid turn ACTIVE (dates moved to follow the last active one); cancelled invoices end them */
export async function syncSubs(studentId: string) {
  const waiting = await prisma.dailySub.findMany({ where: { studentId, status: 'WAITING' }, orderBy: { createdAt: 'asc' } })
  for (const w of waiting) {
    const inv = w.invoiceId ? await prisma.feeInvoice.findUnique({ where: { id: w.invoiceId }, select: { totalAmount: true, paidAmount: true, status: true, refundedAmount: true } }) : null
    if (inv?.status === 'CANCELLED') { await prisma.dailySub.update({ where: { id: w.id }, data: { status: 'ENDED' } }); continue }
    if (!inv || !invoicePaid({ totalAmount: Number(inv.totalAmount), paidAmount: Number(inv.paidAmount), status: inv.status, refundedAmount: Number(inv.refundedAmount ?? 0) })) continue
    const all = await prisma.dailySub.findMany({ where: { studentId, status: 'ACTIVE' }, select: { kind: true, status: true, fromDay: true, toDay: true } })
    const p = nextPeriod(subState(all, cairoToday()).lastEnd, cairoToday(), (w.plan ?? 'M1') as PlanKey)
    await prisma.dailySub.updateMany({ where: { id: w.id, status: 'WAITING' }, data: { status: 'ACTIVE', ...p } })
  }
}

/** the child's subscription state (after a sync) */
export async function subOf(studentId: string) {
  await syncSubs(studentId)
  const subs = await prisma.dailySub.findMany({ where: { studentId }, select: { kind: true, status: true, fromDay: true, toDay: true } })
  return subState(subs, cairoToday())
}

/** may this child play because of a bought / trial period? (the course rule is in mayPlay) */
export async function hasSub(studentId: string) { return (await subOf(studentId)).active }

type Parent = { id: string; guardianId: string }
/** a parent's child by student id or family member id → the student id (a family member becomes a student the booking way) */
async function childStudent(parent: Parent, ref: { studentId?: string | null; memberId?: string | null }): Promise<string> {
  const { familyOf } = await import('@/lib/accounts/engine')
  const fam = await familyOf(parent.guardianId)
  const person = fam.find((p) => (ref.studentId && p.studentId === ref.studentId) || (ref.memberId && p.memberId === ref.memberId))
  if (!person) throw new SalesError('NOT_YOURS', 'Not a child of your family · مش طفل من عيلتك', 403)
  if (person.studentId) return person.studentId
  const guardian = await prisma.guardian.findUnique({ where: { id: parent.guardianId } })
  const campus = await prisma.campus.findFirst({ where: { kind: 'MAIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (!guardian || !campus) throw new SalesError('NO_PLACE', 'Not ready yet · لسه مش جاهز', 409)
  const { BookingError, studentFor } = await import('@/lib/bookings/engine')
  try { return await studentFor(person, guardian, campus.id, true) } catch (e) { throw e instanceof BookingError ? new SalesError(e.code, e.message, e.status) : e }
}

/** S1809: a child in an active group plays free — nothing to try or buy */
async function notInCourse(studentId: string) {
  if ((await prisma.studentEnrollment.count({ where: { studentId, status: 'ACTIVE' } })) > 0) throw new SalesError('FREE', 'Free with the course already · ببلاش مع الكورس بالفعل', 409)
}

export async function parentOf(userId: string): Promise<Parent | null> {
  const g = await prisma.guardian.findFirst({ where: { userId, isActive: true }, select: { id: true } })
  return g ? { id: userId, guardianId: g.id } : null
}

/** the free trial — once per child, only while selling is on */
export async function startTrial(parent: Parent, ref: { studentId?: string | null; memberId?: string | null }) {
  const s = await salesSettings()
  if (!s.on || !s.trialDays) throw new SalesError('NOT_SOLD', 'Not open yet · لسه مش متاح', 409)
  const studentId = await childStudent(parent, ref)
  await notInCourse(studentId)
  const st = await subOf(studentId)
  if (st.trialUsed) throw new SalesError('TRIAL_USED', 'The free week was used before · الأسبوع المجاني اتاخد قبل كده', 409)
  if (st.active) throw new SalesError('ACTIVE', 'Already open for this child · مفتوح للطفل ده بالفعل', 409)
  const p = trialPeriod(cairoToday(), s.trialDays)
  await prisma.$transaction(async (tx) => {
    // S2627: two parents at the same moment both passed the check above — the child's row is locked and checked again, like buy()
    await tx.$queryRaw`SELECT id FROM Student WHERE id = ${studentId} FOR UPDATE`
    if (await tx.dailySub.count({ where: { studentId, kind: 'TRIAL' } })) throw new SalesError('TRIAL_USED', 'The free week was used before · الأسبوع المجاني اتاخد قبل كده', 409)
    await tx.dailySub.create({ data: { studentId, kind: 'TRIAL', status: 'ACTIVE', ...p, createdById: parent.id } })
  })
  try {
    const g = await prisma.guardian.findUnique({ where: { id: parent.guardianId }, select: { phoneNumber: true, firstName: true, lastName: true } })
    const { touchContact } = await import('@/lib/crm/engine')
    await touchContact({ phone: g?.phoneNumber, guardianId: parent.guardianId, source: 'NOVA_DAILY', event: { kind: 'GIFT_START', refType: 'DAILY_TRIAL', refId: studentId, note: 'Nova Daily trial' }, byUserId: parent.id })
  } catch { /* the CRM never blocks the trial */ }
  return { studentId, ...p }
}

/** buying a plan → one invoice (WAITING until paid); the wallet pays it at once when it can */
export async function buy(parent: Parent, ref: { studentId?: string | null; memberId?: string | null }, plan: PlanKey) {
  const s = await salesSettings()
  if (!s.on) throw new SalesError('NOT_SOLD', 'Not open yet · لسه مش متاح', 409)
  const studentId = await childStudent(parent, ref)
  await notInCourse(studentId)
  const siblings = (await (await import('@/lib/accounts/engine')).familyOf(parent.guardianId)).map((p) => p.studentId).filter((x): x is string => !!x && x !== studentId)
  const today = cairoToday()
  const siblingPaid = siblings.length > 0 && (await prisma.dailySub.count({ where: { studentId: { in: siblings }, kind: 'PAID', status: 'ACTIVE', toDay: { gte: today } } })) > 0
  const price = priceFor(s, plan, siblingPaid)
  if (price == null) throw new SalesError('NOT_SOLD', 'This plan is not sold · الباقة دي مش متاحة', 409)
  if ((await subOf(studentId)).waiting) throw new SalesError('WAITING', 'An invoice is already waiting to be paid · فيه فاتورة مستنية الدفع', 409)
  const [dueDate, bankAccounts] = await Promise.all([invoiceDueDate(), paymentAccountsSnapshot()])
  const year = Number(today.slice(0, 4))
  const label = `Nova Daily — ${PLAN_NAMES[plan][1]}`
  const invId = await prisma.$transaction(async (tx) => {
    // NV21 (22/12): a double tap made TWO invoices (both passed the «waiting» check above at once) — lock the child's row
    // and check again inside the transaction, so the second tap waits and then sees the first invoice
    await tx.$queryRaw`SELECT id FROM Student WHERE id = ${studentId} FOR UPDATE`
    if (await tx.dailySub.count({ where: { studentId, status: 'WAITING' } })) throw new SalesError('WAITING', 'An invoice is already waiting to be paid · فيه فاتورة مستنية الدفع', 409)
    const inv = await createWithInvoiceNumber((challanNumber) => tx.feeInvoice.create({
      data: { challanNumber, studentId, month: label, academicYear: `${year}-${year + 1}`, dueDate, subtotal: price, discount: 0, totalAmount: price, status: 'ISSUED', bankAccounts, issuedBy: parent.id, items: { create: [{ description: label, amount: price }] } },
    }), tx)
    await tx.dailySub.create({ data: { studentId, kind: 'PAID', plan, status: 'WAITING', fromDay: today, toDay: today, invoiceId: inv.id, price, createdById: parent.id } })
    return inv.id
  })
  try { await (await import('@/lib/wallet/engine')).autoPay(studentId, { userId: parent.id, preferInvoiceId: invId }) } catch { /* paid later the usual way */ }
  await syncSubs(studentId)
  return { studentId, invoiceId: invId, price, ...(await subOf(studentId)) }
}

/** the family screen: each child with its state and the plans it can buy */
export async function familyOffer(parent: Parent) {
  const s = await salesSettings()
  const { familyOf } = await import('@/lib/accounts/engine')
  const fam = await familyOf(parent.guardianId)
  const { dailyOn } = await import('./engine')
  const on = await dailyOn()
  const kids = []
  for (const p of fam.filter((x) => !x.isSelf)) {
    const enrolled = p.studentId ? (await prisma.studentEnrollment.count({ where: { studentId: p.studentId, status: 'ACTIVE' } })) > 0 : false
    const st = p.studentId ? await subOf(p.studentId) : subState([], cairoToday())
    const waitingInvoice = p.studentId && st.waiting ? (await prisma.dailySub.findFirst({ where: { studentId: p.studentId, status: 'WAITING' }, select: { invoiceId: true } }))?.invoiceId ?? null : null
    kids.push({ key: p.key, studentId: p.studentId, memberId: p.memberId, firstName: p.firstName, age: p.age, enrolled, ...st, waitingInvoice })
  }
  return { on: on && s.on, trialDays: s.trialDays, plans: (Object.keys(s.prices) as PlanKey[]).filter((k) => s.prices[k] > 0).map((k) => ({ key: k, price: s.prices[k], name: PLAN_NAMES[k] })), siblingPct: s.siblingPct, kids }
}

/** daily: a trial ends in N days → tell the family once (S1813); ended periods → ENDED */
export async function salesDailyJob() {
  const { dailyOn } = await import('./engine')
  if (!(await dailyOn())) return { told: 0 }
  const s = await salesSettings()
  const today = cairoToday()
  await prisma.dailySub.updateMany({ where: { status: 'ACTIVE', toDay: { lt: today } }, data: { status: 'ENDED' } })
  if (!s.trialNoticeDays) return { told: 0 }
  const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + s.trialNoticeDays)
  const ending = await prisma.dailySub.findMany({ where: { kind: 'TRIAL', status: 'ACTIVE', noticeSent: false, toDay: { lte: d.toISOString().slice(0, 10) } }, select: { id: true, studentId: true, toDay: true } })
  if (!ending.length) return { told: 0 }
  await prisma.dailySub.updateMany({ where: { id: { in: ending.map((e) => e.id) } }, data: { noticeSent: true } })
  const { notifyFamilies } = await import('@/lib/notifications/events')
  const told = await notifyFamilies(ending.map((e) => e.studentId), 'DAILY_TRIAL_END' as never, (c) => ({
    title: `${c.firstName}'s brain-gym report is ready — the free week ends soon`, titleAr: `تقرير ${c.firstName} في جيم المخ جاهز — الأسبوع المجاني قرب يخلص`,
    message: 'See the skills and keep the streak going with a plan.', messageAr: 'شوف مهاراته وكمّل العدّاد بباقة.', relatedId: c.id,
  })).catch(() => 0)
  return { told }
}

/** S1814 owner numbers: trials, paid, trial → paid %, stopped, income from paid Nova Daily invoices */
export async function salesNumbers(months = 3) {
  const from = new Date(); from.setUTCMonth(from.getUTCMonth() - months)
  const today = cairoToday()
  const [trials, paidSubs, activeNow, ended] = await Promise.all([
    prisma.dailySub.findMany({ where: { kind: 'TRIAL', createdAt: { gte: from } }, select: { studentId: true } }),
    prisma.dailySub.findMany({ where: { kind: 'PAID', status: { in: ['ACTIVE', 'ENDED'] }, createdAt: { gte: from } }, select: { studentId: true, invoiceId: true } }),
    prisma.dailySub.count({ where: { status: 'ACTIVE', fromDay: { lte: today }, toDay: { gte: today } } }),
    prisma.dailySub.findMany({ where: { status: 'ENDED', kind: 'PAID', createdAt: { gte: from } }, select: { studentId: true } }),
  ])
  const trialKids = new Set(trials.map((t) => t.studentId))
  const converted = new Set(paidSubs.filter((p) => trialKids.has(p.studentId)).map((p) => p.studentId))
  const stillActive = new Set((await prisma.dailySub.findMany({ where: { status: { in: ['ACTIVE', 'WAITING'] }, studentId: { in: ended.map((e) => e.studentId) } }, select: { studentId: true } })).map((x) => x.studentId))
  const inv = await prisma.feeInvoice.findMany({ where: { id: { in: paidSubs.map((p) => p.invoiceId).filter(Boolean) as string[] } }, select: { paidAmount: true, refundedAmount: true } })
  return {
    months, trials: trialKids.size, paid: new Set(paidSubs.map((p) => p.studentId)).size, activeNow,
    trialToPaidPct: trialKids.size ? Math.round((converted.size / trialKids.size) * 100) : 0,
    stopped: new Set(ended.map((e) => e.studentId).filter((id) => !stillActive.has(id))).size,
    income: inv.reduce((a, i) => a + Number(i.paidAmount) - Number(i.refundedAmount ?? 0), 0),
  }
}

export type { SalesSettings }

/** S1805: the public puzzle of the day (no account) — one published game for about age 8, the same for everyone today */
async function gymGame(day: string) {
  const games = await prisma.dailyGame.findMany({ where: { status: 'PUBLISHED', ageMin: { lte: 9 }, ageMax: { gte: 7 } }, orderBy: { createdAt: 'asc' }, select: { id: true, template: true, data: true, difficulty: true, titleAr: true, titleEn: true, skill: true, imageId: true, voiceId: true } })
  if (!games.length) return null
  const idx = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % games.length
  return games[idx]
}
export async function publicPuzzle() {
  const { dailyOn } = await import('./engine')
  if (!(await dailyOn()) || !(await salesSettings()).on) return null
  const day = cairoToday()
  const g = await gymGame(day)
  if (!g) return null
  const { makeRound } = await import('./rules')
  return { day, gameId: g.id, titleAr: g.titleAr, titleEn: g.titleEn, skill: g.skill, imageId: g.imageId, voiceId: g.voiceId, round: makeRound(g.template as never, g.data, g.difficulty, `gym:${day}`).round }
}
export async function publicAnswer(answer: unknown) {
  const p = await publicPuzzle()
  if (!p) return null
  const g = (await gymGame(p.day))!
  const { makeRound, grade } = await import('./rules')
  const { round, key } = makeRound(g.template as never, g.data, g.difficulty, `gym:${p.day}`)
  const r = grade(round, key, answer)
  return { correct: r.correct, why: r.correct ? null : key.why ?? null }
}
