/** KITS STAGE 1 (S1440 + owner decision 5): groups whose place has fewer kits than students — a warning list only. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { invFailure, invGate } from '@/lib/inventory/http'
import { groupShortages } from '@/lib/inventory/schedule'

export const dynamic = 'force-dynamic'

export async function GET() {
  const g = await invGate('read')
  if (g.error) return g.error
  if (g.user.role === 'TEACHER') return errors.forbidden()
  try { return successResponse(await groupShortages(g.places)) } catch (e) { return invFailure(e) }
}
