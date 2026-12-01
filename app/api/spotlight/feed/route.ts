/** 6-3: what the person (or website visitor ?v=) sees in one place — ?placement=SITE_BAR | DASH_BAR | CARD | POPUP. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { spotlightsFor } from '@/lib/spotlight/engine'
import { PLACEMENTS, type Placement } from '@/lib/spotlight/rules'
import { anyone, fail } from '@/lib/spotlight/http'

export async function GET(req: NextRequest) {
  const placement = req.nextUrl.searchParams.get('placement') as Placement
  if (!PLACEMENTS.includes(placement)) return errors.badRequest('placement')
  try { return successResponse(await spotlightsFor(await anyone(), req.nextUrl.searchParams.get('v'), placement)) } catch (e) { return fail(e) }
}
