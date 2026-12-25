/**
 * S2421 + S816–S819 (owner 24/12 «قبل الاطلاق»): every money IN from a partner gets a numbered receipt (TN-PRC), every money OUT
 * to a partner waits for its manager to confirm «received» in the portal (when, who, device, IP). Our account numbers (Settings →
 * Payments) are shown beside «send a transfer picture». Never breaks the payment that called it.
 */
import { prisma } from '@/lib/prisma'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { publicPaymentAccounts } from '@/lib/fees/payment-settings'
import { placeWhere, type PortalCtx } from './server'

type Out<T = undefined> = { ok: true; value: T } | { ok: false; code: string; message: string }
const bad = (message: string, code = 'INVALID'): Out<never> => ({ ok: false, code, message })
const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

async function managers(partnerId: string) {
  return (await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', partnerRole: 'MANAGER', isActive: true }, select: { id: true } })).map((u) => u.id)
}

/** After a payment is recorded on a partner statement. */
export async function afterPartnerPayment(partnerId: string, statementNumber: string, paymentId: string, direction: string, amount: number, receiptNumber: string | null, opts: { quiet?: boolean } = {}) {
  if (opts.quiet) return
  const ids = await managers(partnerId)
  if (!ids.length) return
  if (direction === 'PARTNER_TO_TECHNOVA') {
    await notifyUsers(ids, 'PARTNER_STATEMENT', {
      title: `Receipt ${receiptNumber ?? ''}`.trim(), titleAr: `إيصال ${receiptNumber ?? ''}`.trim(),
      message: `We received ${money(amount)} EGP on statement ${statementNumber}. The receipt is in your portal (Money).`,
      messageAr: `استلمنا ${money(amount)} جنيه على كشف ${statementNumber}. الإيصال في بوابتكم (الفلوس).`,
      relatedId: paymentId,
    })
  } else {
    await notifyUsers(ids, 'PARTNER_STATEMENT', {
      title: 'Please confirm you received it', titleAr: 'أكّد إنك استلمت',
      message: `TechNova paid you ${money(amount)} EGP on statement ${statementNumber}. Open the statement in your portal and press «Received».`,
      messageAr: `TechNova دفعتلكم ${money(amount)} جنيه على كشف ${statementNumber}. افتح الكشف في البوابة ودوس «استلمت».`,
      relatedId: paymentId,
    })
  }
}

/** The partner's manager confirms money we paid (once; a staff look or another partner's payment is refused). */
export async function confirmReceived(ctx: PortalCtx, paymentId: unknown, device: string | null, ip: string | null): Promise<Out<{ receivedAt: string }>> {
  if (ctx.preview || ctx.demo) return bad('A look only · معاينة بس', 'FORBIDDEN')
  if (ctx.role !== 'MANAGER') return bad('Only the partner’s manager confirms money · مدير الجهة بس هو اللي يأكد الفلوس', 'FORBIDDEN')
  const id = String(paymentId ?? '')
  const p = await prisma.partnerStatementPayment.findFirst({ where: { id, statement: { partnerId: ctx.partnerId, ...placeWhere(ctx) } }, select: { id: true, direction: true, amount: true, statement: { select: { number: true } } } })
  if (!p) return bad('Payment not found · الدفعة مش موجودة', 'NOT_FOUND')
  if (p.direction !== 'TECHNOVA_TO_PARTNER') return bad('This is money you paid: it has a receipt · دي فلوس انتو دفعتوها: ليها إيصال', 'CONFLICT')
  const now = new Date()
  const done = await prisma.partnerStatementPayment.updateMany({ where: { id, receivedAt: null }, data: { receivedAt: now, receivedById: ctx.userId, receivedDevice: device?.slice(0, 255) ?? null, receivedIp: ip?.slice(0, 64) ?? null } })
  if (!done.count) return bad('Already confirmed · اتأكد قبل كده', 'CONFLICT')
  try {
    const partner = await prisma.partner.findUnique({ where: { id: ctx.partnerId }, select: { name: true, accountManagerId: true } })
    const ids = [...(await usersWithPermission('partner_finance', 'read')), partner?.accountManagerId]
    await notifyUsers(ids, 'PARTNER_MONEY', { title: `${partner?.name ?? ''} confirmed ${money(Number(p.amount))} EGP received (${p.statement.number})`, titleAr: `${partner?.name ?? ''} أكّد استلام ${money(Number(p.amount))} جنيه (${p.statement.number})`, message: partner?.name ?? '', messageAr: partner?.name ?? '', relatedId: ctx.partnerId })
  } catch (err) { console.error('[partner-receipt] staff notice failed', err) }
  return { ok: true, value: { receivedAt: now.toISOString() } }
}

/** One payment's receipt (money IN) or «received» slip (money OUT) for printing: the partner's own, or staff. */
export async function paymentSlip(paymentId: string, partnerId?: string, places?: string[] | null) {
  const p = await prisma.partnerStatementPayment.findFirst({
    where: { id: paymentId, ...(partnerId && { statement: { partnerId, ...(places?.length && { campusId: { in: places } }) } }) },
    select: { id: true, direction: true, amount: true, method: true, paidAt: true, reference: true, receiptNumber: true, receivedAt: true, receivedById: true, receivedDevice: true, createdAt: true, statement: { select: { number: true, partnerId: true, totalDue: true, payments: { select: { id: true, amount: true, createdAt: true } }, partner: { select: { name: true } } } } },
  })
  if (!p) return null
  // S2653: what was left on the statement right after this payment (later payments do not change an old receipt)
  const paidUpTo = p.statement.payments.filter((x) => x.id === p.id || x.createdAt < p.createdAt).reduce((a, x) => a + Number(x.amount), 0)
  const left = Math.max(0, Math.round((Math.abs(Number(p.statement.totalDue)) - paidUpTo) * 100) / 100)
  const by = p.receivedById ? await prisma.user.findUnique({ where: { id: p.receivedById }, select: { displayName: true, email: true } }) : null
  const logo = await prisma.partnerLogo.findUnique({ where: { partnerId: p.statement.partnerId }, select: { updatedAt: true } })
  return {
    id: p.id, kind: p.direction === 'PARTNER_TO_TECHNOVA' ? 'RECEIPT' as const : 'PAYOUT' as const,
    number: p.receiptNumber, amount: Number(p.amount), method: p.method, paidOn: p.paidAt.toISOString().slice(0, 10), reference: p.reference,
    left, statement: p.statement.number, partner: p.statement.partner?.name ?? '',
    received: p.receivedAt ? { at: p.receivedAt.toISOString(), by: by ? (by.displayName || by.email) : null, device: p.receivedDevice } : null,
    logo: logo ? `/api/public/partner-logo/${p.statement.partnerId}?v=${logo.updatedAt.getTime()}` : null,
  }
}

/** S818: where the partner sends money (the same accounts the families see, from Settings → Payments). */
export async function ourAccounts() {
  try { return await publicPaymentAccounts() } catch { return [] }
}

/** Staff + today list: payouts the partner has not confirmed yet (older than `days`). */
export async function unconfirmedPayouts(days = 3) {
  return prisma.partnerStatementPayment.count({ where: { direction: 'TECHNOVA_TO_PARTNER', receivedAt: null, createdAt: { lt: new Date(Date.now() - days * 86_400_000) } } })
}

/** S816: a statement under review changed — the partner's managers see the old and the new total. */
export async function statementChanged(partnerId: string, number: string, before: number, after: number) {
  const ids = await managers(partnerId)
  if (!ids.length) return
  const side = (n: number, ar: boolean) => (n > 0 ? (ar ? `عليكم ${money(n)}` : `you pay ${money(n)}`) : n < 0 ? (ar ? `ليكم ${money(-n)}` : `you receive ${money(-n)}`) : (ar ? 'صفر' : 'zero'))
  await notifyUsers(ids, 'PARTNER_STATEMENT', {
    title: `Statement ${number} was changed`, titleAr: `كشف ${number} اتعدّل`,
    message: `The total moved from ${side(before, false)} to ${side(after, false)} EGP. Open it in your portal to review.`,
    messageAr: `الإجمالي اتغيّر من ${side(before, true)} لـ ${side(after, true)} جنيه. افتحه في البوابة وراجعه.`,
    relatedId: partnerId,
  })
}
