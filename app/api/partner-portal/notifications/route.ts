/**
 * GET  /api/partner-portal/notifications — the signed-in partner person's own notifications (statement ready / approved,
 *      payment received / late — S1127 templates). Found in the ZG09 test (18/12): they were saved but the portal had no bell.
 * POST /api/partner-portal/notifications — mark them all read.
 * Staff looking at the portal (preview) see nothing: these belong to the partner's own people.
 */
import type { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview || ctx.demo) return successResponse({ items: [], unread: 0 })
  try {
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, title: true, message: true, titleAr: true, messageAr: true, isRead: true, createdAt: true } }),
      prisma.notification.count({ where: { userId: ctx.userId, isRead: false } }),
    ])
    return successResponse({ items, unread })
  } catch (e) { console.error('[PP_NOTIFICATIONS]', e); return errors.internal() }
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview || ctx.demo) return successResponse({ updated: 0 })
  try {
    const r = await prisma.notification.updateMany({ where: { userId: ctx.userId, isRead: false }, data: { isRead: true } })
    return successResponse({ updated: r.count })
  } catch (e) { console.error('[PP_NOTIFICATIONS_READ]', e); return errors.internal() }
}
