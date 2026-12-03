/** Item 8-أ (public, shared device): the names of the open live lesson with this code (first name + initial, taken or free). */
import { NextRequest } from 'next/server'
import { errorResponse, successResponse } from '@/lib/api-response'
import { rateLimit, requestIp, MINUTE } from '@/lib/rate-limit-db'
import { cleanCode } from '@/lib/live/rules'
import { rosterByCode } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  if (!(await rateLimit(`live-code:${requestIp(request)}`, 120, 10 * MINUTE)).ok) return errorResponse('RATE_LIMITED', 'Too many tries — wait a little · محاولات كتير — استنى شوية', 429)
  const code = cleanCode((await params).code)
  if (code.length !== 6) return errorResponse('INVALID', 'The code is 6 digits · الكود 6 أرقام', 400)
  try { return successResponse(await rosterByCode(code)) } catch (e) { return liveFail(e) }
}
