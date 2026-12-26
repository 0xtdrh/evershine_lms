/** N3: selling Nova Daily — GET = settings + the owner's numbers (nova_daily:approve); PUT = settings (nova_daily:approve). */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { salesNumbers, salesSettings, saveSalesSettings } from '@/lib/daily/sales'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'approve')) return errors.forbidden()
  return successResponse({ settings: await salesSettings(), numbers: await salesNumbers() })
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'approve')) return errors.forbidden()
  return successResponse(await saveSalesSettings(await req.json().catch(() => ({})), session.user.id))
}
