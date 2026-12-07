/**
 * S446: the «launch week» numbers for the owner — the last 24 Cairo hours, hour by hour (pure maths in ./calc.ts).
 * Company-wide on purpose (Super Admin / Admin: business_growth:update); kept 60 s so a page left open every 5 min is cheap.
 */
import { prisma } from '@/lib/prisma'
import { cached } from '@/lib/cache/ttl'
import { cairoToday } from '@/lib/dates/cairo'
import { bucketByHour, launchAlerts, totalsOf } from './calc'

export async function launchWatch(now = new Date()) {
  return cached('launch:watch', 60_000, async () => {
    const from = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 - 23 * 3_600_000)
    const [bookings, payments, complaints, errors, unanswered, perf] = await Promise.all([
      prisma.courseBooking.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true }, take: 20_000 }),
      prisma.feePayment.findMany({ where: { createdAt: { gte: from }, status: 'COMPLETED' }, select: { createdAt: true, amount: true }, take: 20_000 }),
      prisma.complaint.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true }, take: 20_000 }),
      prisma.errorEvent.findMany({ where: { lastAt: { gte: from } }, select: { lastAt: true }, take: 5_000 }),
      prisma.complaint.count({ where: { status: { in: ['NEW', 'PENDING'] }, firstReplyById: null } }),
      prisma.perfStat.findMany({ where: { day: cairoToday() }, select: { path: true, kind: true, count: true, totalMs: true } }),
    ])
    const rows = bucketByHour(now, {
      bookings: bookings.map((b) => ({ at: b.createdAt })),
      payments: payments.map((p) => ({ at: p.createdAt, amount: Number(p.amount) })),
      complaints: complaints.map((c) => ({ at: c.createdAt })),
      errors: errors.map((e) => ({ at: e.lastAt })),
    })
    // a screen is slow when it was opened 5+ times today and takes more than 3 s on average
    const slow = perf
      .filter((p) => p.count >= 5 && Number(p.totalMs) / p.count > 3000)
      .map((p) => ({ path: p.path, kind: p.kind, avgMs: Math.round(Number(p.totalMs) / p.count), count: p.count }))
      .sort((a, b) => b.avgMs - a.avgMs)
      .slice(0, 5)
    return {
      rows,
      totals: totalsOf(rows),
      unansweredComplaints: unanswered,
      slow,
      alerts: launchAlerts(rows, { unansweredComplaints: unanswered, slowScreens: slow.length }),
      at: now.toISOString(),
    }
  })
}
