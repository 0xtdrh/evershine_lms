/**
 * Packages batch (S580): the offer a partner body opens from its secret link (/pk/<token>). No sign-in; rate-limited.
 * GET  — the packages offered (never our cost, floor or profit); the first open tells us.
 * POST { action: ACCEPT | NOTES | DECLINE, packageId?, name, note? } — answered once.
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { outcome } from '@/lib/partners/http'
import { answerOffer, openOffer } from '@/lib/packages/engine'

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit(`package-offer:ip:${requestIp(request)}`, 40, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const data = await openOffer((await params).token)
  if (!data) return errors.notFound('Offer')
  return successResponse(data)
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit(`package-offer:ip:${requestIp(request)}`, 15, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return errors.badRequest('Nothing was sent · مفيش بيانات')
  return outcome(await answerOffer((await params).token, body as never), 'Saved · اتحفظ')
}
