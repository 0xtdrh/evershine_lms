/**
 * S332 (speed, owner 5/12): the bell / menu badges in ONE place, shared by GET /api/notifications/counts and the
 * single 2-minute GET /api/me/pulse. Staff browsers' polls also run the throttled sweeps (the host allows only a daily
 * cron), so they stay here exactly as they were.
 */
import { prisma } from '@/lib/prisma'
import { summarizeNotificationCounts, type NotificationCounts } from '@/lib/notifications/module-map'

const PORTAL = ['STUDENT', 'PARENT', 'GUARDIAN']

export async function runBadgeSweeps(role: string): Promise<void> {
  // Phase D: overdue complaints escalated / solved ones auto-closed within minutes (throttled to 5 min).
  if (!PORTAL.includes(role)) {
    try { await (await import('@/lib/complaints/engine')).sweepComplaints() } catch { /* never break the badges */ }
  }
  // a02 M3 batch 2: an offer nobody answered in time goes to the next instructor.
  try { await (await import('@/lib/one-to-one/requests')).sweepOffers() } catch { /* never break the badges */ }
  // S637: «your child's week» — Friday 10:00 Cairo, 40 families per poll (throttled to 1 min inside).
  try { await (await import('@/lib/portal/week')).sendWeekly() } catch { /* never break the badges */ }
  // S640: «next month's money» — one message per open «continuing?» question (throttled to 5 min inside).
  try { await (await import('@/lib/portal/next-month')).notifyNextMonth() } catch { /* never break the badges */ }
  // S638: nobody collected a child N minutes after «session over»
  try { await (await import('@/lib/pickup/engine')).pickupLateSweep() } catch { /* never break the badges */ }
  // S2773 / Friday board: the meeting sheets of the coming hour and the owner's Friday message (throttled to 5 min inside)
  if (!PORTAL.includes(role)) { try { await (await import('@/lib/weekly/engine')).weeklySweep() } catch { /* never break the badges */ } }
  // S1353: the quiet hours ended — held WhatsApp messages go out, one summary per family (throttled to 5 min inside)
  try { await (await import('@/lib/quiet/engine')).quietSweep() } catch { /* never break the badges */ }
  // fix batch part د (22/12): the WhatsApp API queue (bulk, retries, the morning after the quiet hours) — once a minute, off without keys
  try { await (await import('@/lib/whatsapp/engine')).waQueueSweep() } catch { /* never break the badges */ }
  // N2 S1945: the brain-gym streak reminder — once a day after the set hour, off until switched on, never in quiet hours
  try { await (await import('@/lib/daily/insights')).remindSweep() } catch { /* never break the badges */ }
  // R1: session reports go out N hours after the session (throttled to 2 min, sending is guarded).
  try { await (await import('@/lib/session-reports/engine')).sweepSessionReports() } catch { /* never break the badges */ }
  // 5-D: announcements published for later; six phases E: held seats (throttled 30 s).
  try {
    await (await import('@/lib/announcements/engine')).deliverDue()
    await (await import('@/lib/bookings/engine')).syncBookings().catch(() => null)
  } catch { /* never break the badges */ }
}

/** Unread notifications per menu module (only `type` is read; (userId, isRead) index). */
export async function unreadCounts(userId: string): Promise<NotificationCounts> {
  const unread = await prisma.notification.findMany({ where: { userId, isRead: false }, select: { type: true } })
  return summarizeNotificationCounts(unread)
}
