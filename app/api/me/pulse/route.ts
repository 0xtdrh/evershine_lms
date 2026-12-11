/**
 * GET /api/me/pulse — S332 (speed, owner 5/12): ONE request every 2 minutes instead of three every 30 s.
 * Gives the badges (+ the throttled sweeps), the bell's unread notifications (≤50 + their real
 * number) and newest 20 read ones, and, for staff, "Your work today".
 * The browser (components/layout/PulseSync.tsx) pauses it while the tab is hidden.
 */

import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { PORTAL_ROLES } from '@/lib/places/rules'
import { todayTasks } from '@/lib/today/server'
import { cached } from '@/lib/cache/ttl'
import { runBadgeSweeps, unreadCounts } from '@/lib/notifications/badge-server'

export const dynamic = 'force-dynamic'

const LIMIT = 20
const UNREAD_LIMIT = 50

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { id, role } = session.user
  await runBadgeSweeps(role)
  const staff = !PORTAL_ROLES.includes(role)
  const [counts, total, rows, unread, unreadTotal, today] = await Promise.all([
    unreadCounts(id),
    prisma.notification.count({ where: { userId: id } }),
    // the archive tab: the newest READ ones (unread ones come in their own list below)
    prisma.notification.findMany({ where: { userId: id, isRead: true }, take: LIMIT, orderBy: { createdAt: 'desc' } }),
    // the inbox tab: every unread one (capped) — before, the inbox was cut from the newest 20 of ANY state, so
    // older unread ones were missed («Your inbox is clear» while the bell said 5)
    prisma.notification.findMany({ where: { userId: id, isRead: false }, take: UNREAD_LIMIT, orderBy: { createdAt: 'desc' } }),
    prisma.notification.count({ where: { userId: id, isRead: false } }),
    // same cache key as GET /api/today, so both answer the same
    staff ? cached(`today:${id}:${role}`, 30_000, () => todayTasks(session.user)) : Promise.resolve([]),
  ])
  return successResponse({
    counts,
    notifications: {
      data: rows,
      unread,
      unreadTotal,
      pagination: { page: 1, limit: LIMIT, total, totalPages: Math.ceil(total / LIMIT) },
    },
    today: { tasks: today },
  })
}
