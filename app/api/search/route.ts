/**
 * GET /api/search?q=&campusId= — S323 «search everything» (screens batch 2, owner 4/12). Staff only (families never);
 * each kind needs its list permission and stays inside the person's places (lib/search/engine.ts). 60 searches a minute.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { rateLimit } from '@/lib/rate-limit-db'
import { searchEverything } from '@/lib/search/engine'

export const dynamic = 'force-dynamic'
const PORTAL = ['STUDENT', 'PARENT', 'GUARDIAN']

export async function GET(req: NextRequest) {
  const s = await requireSession()
  if (s.error) return s.error
  const user = s.session!.user
  if (PORTAL.includes(user.role)) return errors.forbidden()
  const rl = await rateLimit(`search:${user.id}`, 60, 60_000)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  const sp = req.nextUrl.searchParams
  const campusId = sp.get('campusId') || req.cookies.get('tn_place')?.value || null
  return successResponse(await searchEverything(user, sp.get('q') ?? '', campusId))
}
