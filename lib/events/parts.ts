/**
 * S1404 (owner 20/12): a dear camp paid in 2 or 3 parts before it starts, set on the event (tickets.parts). The invoice is the
 * whole price (an event invoice has no group, so it takes part payments); the family sees which part is due when; the daily
 * sweep reminds each late part once and, the day before the event, cancels a booking that is still not fully paid (what was
 * paid goes back to the wallet).
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { ticketsOf } from './special-input'
import { sortDays } from './rules'

const r2 = (n: number) => Math.round(n * 100) / 100
const plus = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const gap = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

/** The parts of one booking: the first today, the last `lastDays` before the first day, the middle one between. Pure. */
export function partsPlan(total: number, parts: number, bookedOn: string, firstDay: string, lastDays = 3): { n: number; amount: number; due: string }[] {
  const last = plus(firstDay, -Math.max(1, lastDays))
  const span = gap(bookedOn, last)
  const k = span <= 0 ? 1 : Math.max(1, Math.min(3, Math.round(parts)))
  if (total <= 0) return []
  const each = Math.floor((total / k) * 100) / 100
  return Array.from({ length: k }, (_, i) => ({
    n: i + 1,
    amount: i === k - 1 ? r2(total - each * (k - 1)) : each,
    due: i === 0 ? bookedOn : i === k - 1 ? last : plus(bookedOn, Math.round((span * i) / (k - 1))),
  }))
}
/** What should be paid by this day, and the first part not yet paid. Pure. */
export function partsState(plan: { n: number; amount: number; due: string }[], paid: number, today: string) {
  const dueNow = r2(plan.filter((p) => p.due <= today).reduce((s, p) => s + p.amount, 0))
  let acc = 0
  const rows = plan.map((p) => { acc = r2(acc + p.amount); return { ...p, paid: paid + 0.001 >= acc } })
  return { rows, dueNow, late: paid + 0.001 < dueNow, next: rows.find((p) => !p.paid) ?? null }
}

/** The plan of a booking, or null when it pays at once. */
export function planOf(e: { tickets: unknown; days: { date: string; start: string }[] }, total: number, bookedOn: string) {
  const t = ticketsOf(e.tickets)
  if (!t.parts || total <= 0 || (t.partsFrom != null && total < t.partsFrom)) return null
  const plan = partsPlan(total, t.parts, bookedOn, sortDays(e.days)[0].date, t.lastDays ?? 3)
  return plan.length > 1 ? plan : null
}

/** Daily: remind a late part once; the day before the event, a booking still not paid in full is cancelled. */
export async function partsSweep() {
  const today = cairoToday()
  const rows = await prisma.eventBooking.findMany({
    where: { status: 'CONFIRMED', invoiceId: { not: null }, event: { status: 'PUBLISHED', days: { some: { date: { gt: today } } } } },
    select: { id: true, guardianId: true, invoiceId: true, total: true, confirmedAt: true, createdAt: true, event: { select: { id: true, titleEn: true, titleAr: true, tickets: true, days: { select: { date: true, start: true } } } } },
    take: 2000,
  })
  const { notifyGuardian } = await import('@/lib/notifications/events')
  let told = 0, cancelled = 0
  for (const b of rows) {
    const t = ticketsOf(b.event.tickets)
    if (!t.parts) continue
    if (!(Number(b.total) > 0) || (t.partsFrom != null && Number(b.total) < t.partsFrom)) continue
    const inv = await prisma.feeInvoice.findUnique({ where: { id: b.invoiceId! }, select: { totalAmount: true, paidAmount: true, refundedAmount: true } })
    if (!inv) continue
    const paid = Number(inv.paidAmount) - Number(inv.refundedAmount)
    const first = sortDays(b.event.days)[0].date
    if (today >= plus(first, -1) && paid + 0.001 < Number(inv.totalAmount)) {
      const { cancelForUnpaid } = await import('./engine')
      const out = await cancelForUnpaid(b.id).catch((err) => { console.error('[EVENT_PARTS_CANCEL]', err); return null })
      if (out && b.guardianId) {
        await notifyGuardian(b.guardianId, 'EVENT_UPDATE', { title: `Booking cancelled: ${b.event.titleEn}`, message: `The price was not paid in full before the event.${out.refunded ? ` ${out.refunded} EGP went back to your wallet.` : ''}`, titleAr: `الحجز اتلغى: ${b.event.titleAr}`, messageAr: `المبلغ مااتدفعش كله قبل الفعالية.${out.refunded ? ` ${out.refunded} ج رجعوا للمحفظة.` : ''}`, relatedId: b.event.id })
        cancelled++
      }
      continue
    }
    // the day-before rule above holds for every booking of the event; reminders only when its plan has parts (a late booking pays at once)
    const plan = planOf(b.event, Number(b.total), (b.confirmedAt ?? b.createdAt).toISOString().slice(0, 10))
    if (!plan) continue
    const s = partsState(plan, paid, today)
    if (!s.late || !s.next || !b.guardianId) continue
    const key = `EPP:${b.id}:${s.next.n}`
    if (await prisma.notification.count({ where: { relatedId: key } })) continue
    const left = r2(s.dueNow - paid), day = plus(first, -1).split('-').reverse().join('/')
    await notifyGuardian(b.guardianId, 'EVENT_UPDATE', { title: `Part ${s.next.n} of ${b.event.titleEn} is due`, message: `Pay ${left} EGP. The booking must be paid in full by ${day}, or it is cancelled.`, titleAr: `الجزء ${s.next.n} من ${b.event.titleAr} معاده جه`, messageAr: `ادفعوا ${left} ج. الحجز لازم يتدفع كله قبل ${day}، وإلا بيتلغي.`, relatedId: key })
    told++
  }
  return { told, cancelled }
}
