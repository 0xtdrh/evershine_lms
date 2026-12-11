/** GET /api/partner-portal/referral — partners B1: the referral body's one screen (the link, how many came; counts only). */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalReferral } from '@/lib/partner-portal/engine'
import { portalLog } from '@/lib/partner-portal/server'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  const data = await portalReferral(ctx)
  if (!data) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  await portalLog(ctx, 'REFERRAL')
  return successResponse(data)
}
