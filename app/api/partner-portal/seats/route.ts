/** GET /api/partner-portal/seats — partners B1: the children a sponsor pays for (names, course, attendance; read only). */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalSeats } from '@/lib/partner-portal/engine'
import { portalLog } from '@/lib/partner-portal/server'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  const data = await portalSeats(ctx)
  if (!data) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  await portalLog(ctx, 'SEATS')
  return successResponse(data)
}
