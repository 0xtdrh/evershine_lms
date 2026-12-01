/** 6-1-ب: GET ?dob=YYYY-MM-DD&campusId=&slug= — the ready cards for a child of this age (no sign-in; rate-limited). */
import { NextRequest } from 'next/server'
import { successResponse, errors } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { suggest } from '@/lib/register/engine'
import { fail } from '@/lib/register/http'

export async function GET(req: NextRequest) {
  const limited = await rateLimit(`register-suggest:ip:${requestIp(req)}`, 120, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const p = req.nextUrl.searchParams
  try { return successResponse(await suggest({ dob: p.get('dob'), campusId: p.get('campusId'), slug: p.get('slug') })) } catch (e) { return fail(e) }
}
