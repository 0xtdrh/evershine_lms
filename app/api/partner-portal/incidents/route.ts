/** S547: what happened at the partner's places, in the manager's words (no child names). Managers and coordinators. */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { partnerIncidents } from '@/lib/incidents/partner'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!ctx.demo) await portalLog(ctx, 'INCIDENTS')
  return successResponse(await partnerIncidents(ctx))
}
