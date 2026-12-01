/** 6-5: the customer's offer link — GET the offer (marks it opened) · POST { answer, name, note } accept / decline. Rate-limited. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { decideQuote, publicQuote } from '@/lib/crm/bodies-engine'
import { fail } from '@/lib/crm/http'

type P = { params: Promise<{ token: string }> }

export async function GET(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`quote:ip:${requestIp(req)}`, 120, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const q = await publicQuote((await params).token).catch(() => null)
  return q ? successResponse(q) : errors.notFound('This offer was not found · العرض ده مش موجود')
}

const schema = z.object({ answer: z.enum(['ACCEPT', 'DECLINE']), name: z.string().trim().min(2).max(120), note: z.string().trim().max(1000).nullish() })

export async function POST(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`quote-answer:ip:${requestIp(req)}`, 10, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return successResponse(await decideQuote((await params).token, schema.parse(await req.json()) as never)) } catch (e) { return fail(e) }
}
