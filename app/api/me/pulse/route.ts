/**
 * GET /api/me/pulse — S332 (speed, owner 5/12): ONE request every 2 minutes instead of three every 30 s.
 * Gives the badges (+ the throttled sweeps), the bell's last 20 notifications and, for staff, "Your work today".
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

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { id, role } = session.user
  await runBadgeSweeps(role)
  const staff = !PORTAL_ROLES.includes(role)
  const [counts, total, rows, today] = await Promise.all([
    unreadCounts(id),
    prisma.notification.count({ where: { userId: id } }),
    prisma.notification.findMany({ where: { userId: id }, take: LIMIT, orderBy: { createdAt: 'desc' } }),
    // same cache key as GET /api/today, so both answer the same
    staff ? cached(`today:${id}:${role}`, 30_000, () => todayTasks(session.user)) : Promise.resolve([]),
  ])
  return successResponse({
    counts,
    notifications: { data: rows, pagination: { page: 1, limit: LIMIT, total, totalPages: Math.ceil(total / LIMIT) } },
    today: { tasks: today },
  })
}
