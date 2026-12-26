/**
 * The WhatsApp API screen (fix batch part د, 22/12): GET = month counter, outbox, «send by hand», replies, stop list
 * (bulk_messages:read); PUT = settings (platform_settings:update); POST { act: 'handled', kind: 'message'|'reply', id }
 * (bulk_messages:read) or { act: 'start', phone } (take a phone off the stop list, platform_settings:update).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { markHandled, saveWaSettings, waOverview } from '@/lib/whatsapp/engine'
import { prisma } from '@/lib/prisma'
import { phoneKey } from '@/lib/whatsapp/rules'

const can = (role: string, res: string, act: string) => checkPermission(role as never, res as never, act as never)

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  if (!can(session.user.role, 'bulk_messages', 'read')) return errors.forbidden()
  const o = await waOverview(session.user)
  return successResponse({ ...o, canEdit: can(session.user.role, 'platform_settings', 'update') })
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!can(session.user.role, 'platform_settings', 'update')) return errors.forbidden()
  try { return successResponse(await saveWaSettings(await req.json(), session.user.id)) }
  catch { return errors.badRequest('Check the settings · راجع الإعدادات') }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const b = await req.json().catch(() => ({})) as { act?: string; kind?: string; id?: string; phone?: string }
  if (b.act === 'handled' && (b.kind === 'message' || b.kind === 'reply') && b.id) {
    if (!can(session.user.role, 'bulk_messages', 'read')) return errors.forbidden()
    return successResponse({ done: await markHandled(b.kind, String(b.id), session.user.id) })
  }
  if (b.act === 'start' && b.phone) {
    if (!can(session.user.role, 'platform_settings', 'update')) return errors.forbidden()
    return successResponse({ removed: (await prisma.whatsAppOptOut.deleteMany({ where: { phone: phoneKey(String(b.phone)) } })).count })
  }
  return errors.badRequest('Unknown action · طلب مش معروف')
}
