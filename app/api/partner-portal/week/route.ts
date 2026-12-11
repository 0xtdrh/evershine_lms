/** GET /api/partner-portal/week — S793: the person's «first week» steps; POST { key } — tick one. */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { tickWeekStep, weekState } from '@/lib/partner-portal/engine'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  return successResponse(await weekState(ctx))
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  const body = (await request.json().catch(() => null)) as { key?: unknown } | null
  if (!(await tickWeekStep(ctx, String(body?.key ?? '')))) return errors.badRequest('Unknown step · الخطوة دي مش موجودة')
  return successResponse(await weekState(ctx))
}
