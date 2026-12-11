/** GET /api/partner-portal/groups/[id] — partners B1: one group: its students (names + attendance only). Logged. */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalGroup } from '@/lib/partner-portal/engine'
import { portalLog } from '@/lib/partner-portal/server'
import { teaches } from '@/lib/partner-portal/rules'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!teaches(ctx.coops)) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const { id } = await params
  const g = await portalGroup(ctx, id)
  if (!g) return errors.notFound('Group')
  await portalLog(ctx, 'GROUP', id)
  return successResponse(g)
}
