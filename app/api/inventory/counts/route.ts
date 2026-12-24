/** KITS STAGE 1 (S1448): GET = counts (?ym); POST { campusId } = start (or reopen the open one) for a place. */
import { NextRequest } from 'next/server'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { listCounts, startCount } from '@/lib/inventory/counts'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const g = await invGate('read')
  if (g.error) return g.error
  try { return successResponse(await listCounts(g.places, request.nextUrl.searchParams.get('ym') || undefined)) } catch (e) { return invFailure(e) }
}

export async function POST(request: NextRequest) {
  const g = await invGate('update')
  if (g.error) return g.error
  const b = (await body(request)) as { campusId?: string } | null
  if (!b?.campusId) return errors.badRequest('campusId · المكان')
  try { return createdResponse(await startCount(b.campusId, g.user, g.places)) } catch (e) { return invFailure(e) }
}
