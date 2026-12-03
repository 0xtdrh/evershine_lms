/** Item 8-أ: the whole live lesson once (S233) — for an approved student device (?t&k=student) or the projector (?t&k=screen). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { liveContent } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  try { return successResponse(await liveContent(String(sp.get('t') ?? '').slice(0, 64), sp.get('k') === 'screen' ? 'screen' : 'student')) } catch (e) { return liveFail(e) }
}
