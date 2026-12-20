/**
 * S1384 (owner 20/12) — before an event is closed the team sees what is still open: money nobody paid, children with no
 * attendance tick, and the families who waited for a seat; those families are told, with the next event that suits their child.
 * Closing itself is in ./engine.ts (closeEvent).
 */
import { prisma } from '@/lib/prisma'
import { dayLine, eventFor, familyEvents, type Full } from './engine'
import { claimInvite, refused } from './invites'
import type { Who } from '@/lib/places/server'

export async function closePreview(user: Who, id: string) {
  const e = await eventFor(user, id)
  const rows = await prisma.eventBooking.findMany({
    where: { eventId: id, status: { in: ['CONFIRMED', 'WAITING'] } }, orderBy: { createdAt: 'asc' },
    select: { status: true, invoiceId: true, contactName: true, guardianId: true, attendees: { where: { kind: 'CHILD' }, select: { _count: { select: { checkins: true } } } } },
  })
  const sure = rows.filter((b) => b.status === 'CONFIRMED'), waiting = rows.filter((b) => b.status === 'WAITING')
  const invoices = new Map((await prisma.feeInvoice.findMany({ where: { id: { in: sure.map((b) => b.invoiceId).filter((x): x is string => !!x) }, status: { not: 'CANCELLED' } }, select: { id: true, totalAmount: true, paidAmount: true } })).map((i) => [i.id, Math.round((Number(i.totalAmount) - Number(i.paidAmount)) * 100) / 100]))
  const unpaid = sure.map((b) => ({ name: b.contactName, left: (b.invoiceId && invoices.get(b.invoiceId)) || 0, invoiceId: b.invoiceId })).filter((b) => b.left > 0)
  const kids = sure.flatMap((b) => b.attendees)
  return {
    ended: e.status !== 'PUBLISHED',
    unpaid, unpaidTotal: Math.round(unpaid.reduce((s, b) => s + b.left, 0) * 100) / 100,
    noTick: kids.filter((k) => !k._count.checkins).length, children: kids.length,
    waiting: { families: waiting.length, children: waiting.reduce((s, b) => s + b.attendees.length, 0) },
  }
}

/** The families who waited and got no seat: thank you, and the next event that suits their child (never offered to who said «no offers»). */
export async function tellWaiting(e: Full) {
  const ids = [...new Set((await prisma.eventBooking.findMany({ where: { eventId: e.id, status: 'WAITING', guardianId: { not: null } }, select: { guardianId: true } })).map((b) => b.guardianId!))]
  if (!ids.length) return 0
  const { notifyGuardian } = await import('@/lib/notifications/events')
  const quiet = await refused(ids)
  let told = 0
  for (const g of ids) {
    try {
      const fits = quiet.has(g) ? [] : (await familyEvents(g)).events.filter((x) => x.id !== e.id && x.seatsLeft !== 0)
      const next = fits.find((x) => x.kind === e.kind) ?? fits[0]
      if (next) await claimInvite(next.id, g, null, 'WAITING', null) // so the automatic invitations do not repeat it
      if (await notifyGuardian(g, 'EVENT_UPDATE', {
        title: `No seat this time: ${e.titleEn}`, titleAr: `المرة دي ماجاش مكان: ${e.titleAr}`,
        message: next ? `Thank you for waiting. Next one: ${next.title.en}, ${next.when.en}. Book early from the events page.` : 'Thank you for waiting. We tell you when a new event opens.',
        messageAr: next ? `شكرًا إنكم استنيتوا. الفعالية الجاية: ${next.title.ar}، ${next.when.ar}. احجزوا بدري من صفحة الفعاليات.` : 'شكرًا إنكم استنيتوا. هنبلّغكم أول ما فعالية جديدة تفتح.',
        relatedId: next?.id ?? e.id,
      })) told++
    } catch (err) { console.warn('[EVENT_WAITING_TOLD]', err) }
  }
  return told
}
