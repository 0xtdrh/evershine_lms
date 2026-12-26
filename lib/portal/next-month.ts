/**
 * S640 «next month's money» (owner 9/12) — the engine. For each child whose «continuing?» question is open (renewal
 * request PENDING / YES, monthly course, group still running): the estimate from the SAME functions the real invoice
 * uses (cyclePrice, computeForInvoice, the fee rules), the wallet, and the day the next month starts. Read-only: it never
 * writes (no invoice, no fee charge). Pure maths in next-month-calc.ts. Server-only.
 */

import { prisma } from '@/lib/prisma'
import { cyclePrice } from '@/lib/pricing/group-price'
import { computeForInvoice } from '@/lib/discounts/engine'
import { feeContext } from '@/lib/fees-extra/engine'
import { periodKey, resolveFee, type FeeFrequency } from '@/lib/fees-extra/rules'
import { prepaidTotal } from '@/lib/wallet/engine'
import { nextMonthMoney, showNextMonth, type NextMonthMoney } from './next-month-calc'

export interface NextMonthCard extends NextMonthMoney {
  studentId: string
  groupId: string
  group: string
  renewal: 'PENDING' | 'YES'
  /** the first session of the next month (YYYY-MM-DD) = the invoice comes then */
  startsOn: string | null
}

const num = (v: unknown) => Number(v ?? 0)

/** Fees that would be charged on the next invoice (REQUIRED, not charged for that period yet). Read-only. */
async function feesThen(studentId: string, classSectionId: string, at: Date) {
  const types = await prisma.feeType.findMany({ where: { isActive: true, frequency: { not: 'MANUAL' } }, include: { rules: true }, orderBy: { sortOrder: 'asc' } })
  if (!types.length) return []
  const ctx = await feeContext(studentId, classSectionId)
  const out: { name: string; amount: number }[] = []
  for (const t of types) {
    const r = resolveFee({ amount: num(t.amount), frequency: t.frequency as FeeFrequency, defaultMode: t.defaultMode, onUnpaid: t.onUnpaid }, t.rules.map((x) => ({ ...x, amount: x.amount === null ? null : num(x.amount) })), ctx)
    if (r.mode !== 'REQUIRED' || r.amount <= 0) continue
    const key = periodKey(r.frequency, { date: at, levelId: ctx.LEVEL })
    if (!key) continue
    const done = await prisma.studentFeeCharge.findUnique({ where: { feeTypeId_studentId_periodKey: { feeTypeId: t.id, studentId, periodKey: key } }, select: { invoiceId: true } })
    if (done) {
      const inv = await prisma.feeInvoice.findUnique({ where: { id: done.invoiceId }, select: { status: true } })
      if (inv && inv.status !== 'CANCELLED') continue
    }
    out.push({ name: t.nameAr || t.nameEn, amount: r.amount })
  }
  return out
}

export async function nextMonthFor(studentIds: string[]): Promise<NextMonthCard[]> {
  if (!studentIds.length) return []
  const reqs = await prisma.renewalRequest.findMany({
    where: { studentId: { in: studentIds }, status: { in: ['PENDING', 'YES'] } },
    orderBy: { createdAt: 'desc' }, select: { studentId: true, status: true, classSectionId: true },
  })
  const out: NextMonthCard[] = []
  for (const q of reqs) {
    const g = await prisma.classSection.findUnique({
      where: { id: q.classSectionId },
      select: { id: true, status: true, className: true, sectionName: true, campusId: true, priceOverride: true, level: { select: { id: true, pricingType: true, monthlyPrice: true, fullLevelPrice: true } } },
    })
    if (!g?.level || !showNextMonth({ renewal: q.status, pricingType: g.level.pricingType, groupActive: g.status === 'ACTIVE' })) continue
    // still in this group (not taken off / moved since the question)
    const enr = await prisma.studentEnrollment.count({ where: { studentId: q.studentId, classSectionId: g.id, status: 'ACTIVE' } })
    if (!enr) continue
    const up = await import('@/lib/schedule/student-upcoming').then((m) => m.studentUpcomingSessions(q.studentId, { days: 60, limit: 20 })).catch(() => null)
    const startsOn = up?.sessions.find((s) => s.groupId === g.id && s.sessionNumber === 1 && s.status !== 'CANCELLED')?.date ?? null
    const at = startsOn ? new Date(`${startsOn}T12:00:00Z`) : new Date()
    const price = await (await import('@/lib/family-packages/engine')).monthPriceFor(q.studentId, g.id, await cyclePrice(g.level, g.campusId, g.priceOverride))
    const disc = await computeForInvoice(prisma as never, q.studentId, g.id, price, { now: at })
    const fees = await feesThen(q.studentId, g.id, at)
    const wallet = await prepaidTotal(null, [q.studentId])
    out.push({
      studentId: q.studentId, groupId: g.id, group: `${g.className} ${g.sectionName ?? ''}`.trim(), renewal: q.status as 'PENDING' | 'YES', startsOn,
      ...nextMonthMoney(price, disc.lines.map((l) => ({ name: l.label, amount: l.amount })), fees, wallet),
    })
  }
  return out
}

let lastNotify = 0
/**
 * ONE message per «continuing?» question (owner: a single notification): the estimate to every parent who may see money
 * (X13) — and the student when he sees his invoices. Runs from the badge poll (throttled 5 min). Never throws.
 */
export async function notifyNextMonth(): Promise<number> {
  try {
    if (Date.now() - lastNotify < 300_000) return 0
    lastNotify = Date.now()
    const reqs = await prisma.renewalRequest.findMany({
      where: { status: { in: ['PENDING', 'YES'] }, createdAt: { gte: new Date(Date.now() - 3 * 86_400_000) } },
      select: { id: true, studentId: true }, take: 200,
    })
    if (!reqs.length) return 0
    const told = new Set((await prisma.notification.findMany({ where: { type: 'NEXT_MONTH_MONEY', relatedId: { in: reqs.map((r) => r.id) } }, select: { relatedId: true } })).map((n) => n.relatedId))
    const { notifyUsers } = await import('@/lib/notifications/events')
    const { parentMay } = await import('@/lib/family/access')
    const { studentMoneyViewById } = await import('@/lib/family/student-money')
    let n = 0
    for (const r of reqs.filter((x) => !told.has(x.id))) {
      const [card] = await nextMonthFor([r.studentId])
      const s = await prisma.student.findUnique({ where: { id: r.studentId }, select: { firstName: true, userId: true, guardians: { select: { userId: true } }, parents: { select: { userId: true } } } })
      if (!card || !s) continue
      const users: string[] = []
      for (const g of [...s.guardians, ...s.parents]) if (g.userId && (await parentMay(g.userId, r.studentId, 'MONEY'))) { if (!users.includes(g.userId)) users.push(g.userId) }
      const v = await studentMoneyViewById(r.studentId)
      if (s.userId && v?.invoices) users.push(s.userId)
      const egp = (x: number) => Math.round(x).toLocaleString('en-US')
      n += await notifyUsers(users, 'NEXT_MONTH_MONEY', {
        title: `${s.firstName}'s next month: about ${egp(card.toPay)} EGP`, message: `Estimate ${egp(card.total)} EGP${card.covered ? `, your wallet covers ${egp(card.covered)}` : ''}. Details on the home page.`,
        titleAr: `الشهر الجاي لـ ${s.firstName}: حوالي ${egp(card.toPay)} ج.م`, messageAr: `التقدير ${egp(card.total)} ج.م${card.covered ? `، والمحفظة هتغطي ${egp(card.covered)} ج.م` : ''}. التفاصيل في الرئيسية.`,
        relatedId: r.id,
      })
    }
    return n
  } catch (err) {
    console.error('[NEXT_MONTH_NOTIFY]', err)
    return 0
  }
}
