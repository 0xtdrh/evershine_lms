/** N1: Nova Daily settings (AppSetting `daily.settings`). GET nova_daily:read · PUT nova_daily:approve. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { dailyOn, dailySettings, saveDailySettings } from '@/lib/daily/engine'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'read')) return errors.forbidden()
  return successResponse({ on: await dailyOn(), settings: await dailySettings(), canEdit: checkPermission(session.user.role, 'nova_daily', 'approve') })
}
export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'approve')) return errors.forbidden()
  return successResponse(await saveDailySettings(await req.json().catch(() => ({})), session.user.id))
}
