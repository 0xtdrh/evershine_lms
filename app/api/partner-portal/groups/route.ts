/** GET /api/partner-portal/groups — partners B1: the partner's programmes and groups. */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalGroups } from '@/lib/partner-portal/engine'
import { teaches } from '@/lib/partner-portal/rules'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!teaches(ctx.coops)) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  return successResponse(await portalGroups(ctx))
}
