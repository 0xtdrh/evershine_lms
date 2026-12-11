/** GET /api/partner-portal/home — partners B1: the partner's home (numbers by its way of working). */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { portalHome } from '@/lib/partner-portal/engine'
import { portalLog } from '@/lib/partner-portal/server'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  await portalLog(ctx, 'HOME')
  return successResponse(await portalHome(ctx))
}
