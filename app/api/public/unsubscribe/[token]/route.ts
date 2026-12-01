/** 6-2 (S123): the «stop news and offers» link — GET = who (masked) and the choice · POST { status: NO | YES }. No login. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { rateLimit, requestIp } from '@/lib/rate-limit-db'
import { stopByToken } from '@/lib/messages/engine'

export async function GET(_: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const r = await stopByToken((await params).token)
  return r ? successResponse(r) : errors.notFound('Link')
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit(`unsubscribe:ip:${requestIp(req)}`, 20, 3600_000)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const b = (await req.json().catch(() => null)) as { status?: string } | null
  if (b?.status !== 'NO' && b?.status !== 'YES') return errors.badRequest('status NO or YES')
  const r = await stopByToken((await params).token, b.status)
  return r ? successResponse(r) : errors.notFound('Link')
}
