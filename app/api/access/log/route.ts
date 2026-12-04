/** GET /api/access/log?take= — every permission change: who, when, before → after (Super Admin only). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { changeLog } from '@/lib/access/engine'
import { accessFail, superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  try {
    return successResponse(await changeLog(Number(req.nextUrl.searchParams.get('take') ?? 100) || 100))
  } catch (e) {
    return accessFail(e)
  }
}
