/** GET /api/partner-portal/money — partners B2: the statements between us (the partner's manager only). */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { moneyAllowed, portalStatements } from '@/lib/partner-portal/money'
import { demoMoney } from '@/lib/partner-portal/demo'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!(await moneyAllowed(ctx))) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  if (ctx.demo) return successResponse(demoMoney().list)
  await portalLog(ctx, 'MONEY')
  return successResponse(await portalStatements(ctx))
}
