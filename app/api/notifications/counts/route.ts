/**
 * GET /api/notifications/counts — total unread + per-module unread counts (sidebar / bottom-bar badges).
 * S332: the screens now get these from the single 2-minute GET /api/me/pulse; this route stays for anything that
 * asks directly. Both share lib/notifications/badge-server.ts (sweeps + counts).
 */

import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { runBadgeSweeps, unreadCounts } from '@/lib/notifications/badge-server'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  await runBadgeSweeps(session.user.role)
  return successResponse(await unreadCounts(session.user.id))
}
