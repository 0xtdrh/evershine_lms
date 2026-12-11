/**
 * S820 (owner 11/12): «money at the partner». A family payment a partner collected is OUR money that is still in the
 * partner's hands, so it must not swell the branch cash box. One money account per partner (kind PARTNER, made on first use):
 *  - we confirm a collected payment → its movement goes IN to that account (not through the payment-method routes);
 *  - the partner pays us on a statement → the same amount goes OUT of it (the real money comes IN through the normal route);
 *  - the statement is fully paid → what is left from that period (the partner's share it kept) goes OUT too.
 * Movements written here carry no source id except the payment's own (feePaymentId), so the automatic sync never doubles them.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'

const r2 = (n: number) => Math.round(n * 100) / 100

/** The partner's account (made on first use). */
export async function heldAccount(partnerId: string): Promise<string> {
  const have = await prisma.moneyAccount.findFirst({ where: { partnerId, kind: 'PARTNER' }, select: { id: true } })
  if (have) return have.id
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true } })
  const made = await prisma.moneyAccount.create({
    data: { name: `عند الشريك — ${p?.name ?? ''}`.slice(0, 100), kind: 'PARTNER', partnerId, campusId: null, openingBalance: 0, openingDate: new Date(`${cairoToday()}T00:00:00.000Z`), notes: 'Family payments this partner collected and has not handed over yet (automatic)', sortOrder: 900 },
    select: { id: true },
  })
  return made.id
}

export async function heldBalance(partnerId: string, until?: Date): Promise<number> {
  const acc = await prisma.moneyAccount.findFirst({ where: { partnerId, kind: 'PARTNER' }, select: { id: true } })
  if (!acc) return 0
  const g = await prisma.moneyMovement.groupBy({ by: ['direction'], where: { accountId: acc.id, ...(until && { date: { lte: until } }) }, _sum: { amount: true } })
  return r2(Number(g.find((x) => x.direction === 'IN')?._sum.amount ?? 0) - Number(g.find((x) => x.direction === 'OUT')?._sum.amount ?? 0))
}

/** A collected payment we just confirmed: its movement belongs to the partner's account. */
export async function placeCollected(paymentId: string, partnerId: string) {
  const pay = await prisma.feePayment.findUnique({ where: { id: paymentId }, select: { id: true, amount: true, paymentMethod: true, paymentDate: true, receiptNumber: true, invoice: { select: { classSection: { select: { campusId: true } } } } } })
  if (!pay) return
  const accountId = await heldAccount(partnerId)
  const data = { accountId, direction: 'IN', amount: pay.amount, date: pay.paymentDate, kind: 'PAYMENT', method: pay.paymentMethod, campusId: pay.invoice?.classSection?.campusId ?? null, note: `${pay.receiptNumber ?? ''} · collected by the partner`.slice(0, 300) }
  // the sync may have placed it through the routes a moment ago: then move it
  const moved = await prisma.moneyMovement.updateMany({ where: { feePaymentId: pay.id }, data: { accountId, note: data.note } })
  if (!moved.count) {
    try { await prisma.moneyMovement.create({ data: { ...data, feePaymentId: pay.id } }) }
    catch { await prisma.moneyMovement.updateMany({ where: { feePaymentId: pay.id }, data: { accountId, note: data.note } }) }
  }
}

/** After a payment on a partner statement. Never throws into the payment. */
export async function afterStatementPayment(statementId: string, direction: string, amount: number, paidAt: Date, status: string) {
  const s = await prisma.partnerStatement.findUnique({ where: { id: statementId }, select: { partnerId: true, number: true, periodTo: true } })
  if (!s) return
  const acc = await prisma.moneyAccount.findFirst({ where: { partnerId: s.partnerId, kind: 'PARTNER' }, select: { id: true } })
  if (!acc) return // this partner never collected anything
  if (direction === 'PARTNER_TO_TECHNOVA') {
    const out = Math.min(amount, Math.max(0, await heldBalance(s.partnerId)))
    if (out > 0.009) await prisma.moneyMovement.create({ data: { accountId: acc.id, direction: 'OUT', amount: r2(out), date: paidAt, kind: 'PARTNER', method: null, campusId: null, note: `${s.number ?? ''} · handed over by the partner`.slice(0, 300) } })
  }
  if (status === 'PAID') {
    // what it collected up to the end of that period and has not handed over = its share, settled inside the statement
    const end = new Date(s.periodTo.getTime() + 86_399_000)
    const left = Math.min(Math.max(0, await heldBalance(s.partnerId, end)), Math.max(0, await heldBalance(s.partnerId)))
    if (left > 0.009) await prisma.moneyMovement.create({ data: { accountId: acc.id, direction: 'OUT', amount: r2(left), date: paidAt, kind: 'PARTNER', method: null, campusId: null, note: `${s.number ?? ''} · the partner's share, settled in the statement`.slice(0, 300) } })
  }
}
