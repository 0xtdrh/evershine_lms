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
