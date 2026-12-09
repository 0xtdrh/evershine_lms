/** Item 8-أ (public, shared device): take a name in the live lesson → a device token; the instructor approves it. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, successResponse } from '@/lib/api-response'
import { rateLimit, requestIp, MINUTE } from '@/lib/rate-limit-db'
import { cleanCode } from '@/lib/live/rules'
import { joinByName } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!(await rateLimit(`live-join:${requestIp(request)}`, 60, 10 * MINUTE)).ok) return errorResponse('RATE_LIMITED', 'Too many tries — wait a little · محاولات كتير — استنى شوية', 429)
  try {
    const v = z.object({ code: z.string().max(12), studentId: z.string().max(40), deviceKey: z.string().min(8).max(64) }).parse(await request.json())
    return successResponse(await joinByName(cleanCode(v.code), v.studentId, v.deviceKey, requestIp(request)))
  } catch (e) { return liveFail(e) }
}
