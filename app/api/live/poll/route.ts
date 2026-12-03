/** Item 8-أ: the tiny 3-second call of a student device (heartbeat + the instructor's step / lock). ?t=<token>&h=1 (page hidden)&s=<step> */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { pollStudent } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  try {
    const s = sp.get('s')
    return successResponse(await pollStudent(String(sp.get('t') ?? '').slice(0, 64), { hidden: sp.get('h') === '1', step: s === null || s === '' ? null : Number(s) }))
  } catch (e) { return liveFail(e) }
}
