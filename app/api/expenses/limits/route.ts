/** GET /api/expenses/limits — owner 8/12: limits follow-up + suggestion (expenses:approve or treasury:update).
 *  POST { single, weekly } — use the suggestion (treasury:update). */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { limitsReport } from '@/lib/expenses/limits-engine'
import { saveTreasurySettings } from '@/lib/treasury/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = session.user.role
  if (!checkPermission(role, 'expenses', 'approve') && !checkPermission(role, 'treasury', 'update')) return errors.forbidden()
  return successResponse(await limitsReport(session.user as never))
}

const schema = z.object({ single: z.number().min(0).max(10_000_000), weekly: z.number().min(0).max(100_000_000) })

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role, 'treasury', 'update')) return errors.forbidden()
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  return successResponse(await saveTreasurySettings({ expenseApprovalFrom: parsed.data.single, expenseWeeklyFrom: parsed.data.weekly }, session.user.id), 'Saved · اتحفظ')
}
