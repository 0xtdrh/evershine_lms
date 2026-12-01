/** 6-3: the viewer clicked the button or closed it — { what: CLICK | CLOSE, v? (a website visitor id) }. Anyone; never fails. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { rateLimit, requestIp } from '@/lib/rate-limit-db'
import { markSpotlight } from '@/lib/spotlight/engine'
import { anyone } from '@/lib/spotlight/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const limited = await rateLimit(`spotlight-mark:ip:${requestIp(req)}`, 60, 60_000)
  if (limited.ok) {
    const b = (await req.json().catch(() => null)) as { what?: string; v?: string } | null
    if (b?.what === 'CLICK' || b?.what === 'CLOSE') await markSpotlight((await params).id, await anyone(), typeof b.v === 'string' ? b.v : null, b.what).catch(() => null)
  }
  return successResponse({ ok: true })
}
