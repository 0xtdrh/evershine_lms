/** GET / PUT /api/treasury/settings — FIN-1: daily count required, after what hour, tolerance, transfers need approval. */

import { checkPermission } from '@/lib/rbac'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { treasuryUser } from '@/lib/treasury/http'
import { getTreasurySettings, saveTreasurySettings } from '@/lib/treasury/engine'
import { withMonthLock } from '@/lib/month-close/with-lock'

const schema = z.object({ dailyCloseRequired: z.boolean().optional(), closeAfterHour: z.number().int().min(0).max(23).optional(), tolerance: z.number().min(0).max(100000).optional(), transferNeedsApproval: z.boolean().optional(), branchToCompany: z.boolean().optional(), expenseApprovalOn: z.boolean().optional(), expenseApprovalFrom: z.number().min(0).max(10_000_000).optional(), expenseWeeklyFrom: z.number().min(0).max(100_000_000).optional(), cashRefundFrom: z.number().min(0).max(10_000_000).optional() })

export async function GET() {
  const u = await treasuryUser('read')
  if ('error' in u) return u.error
  return successResponse(await getTreasurySettings())
}

async function PUT_(request: NextRequest) {
  const u = await treasuryUser('update')
  if ('error' in u) return u.error
  if (!checkPermission(u.user.role as never, 'treasury', 'update')) return errors.forbidden()
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  return successResponse(await saveTreasurySettings(parsed.data, u.user.id))
}

// a03: a write into a closed month answers 409 with the reason
export const PUT = withMonthLock(PUT_)
