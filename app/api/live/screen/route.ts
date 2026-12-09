/** Item 8-أ: the projector's call (no sign-in on the classroom computer: the projector link holds a long secret). ?d=<displayToken> */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { pollScreen } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'
import { requestIp } from '@/lib/rate-limit-db'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try { return successResponse(await pollScreen(String(request.nextUrl.searchParams.get('d') ?? '').slice(0, 64), requestIp(request))) } catch (e) { return liveFail(e) }
}
