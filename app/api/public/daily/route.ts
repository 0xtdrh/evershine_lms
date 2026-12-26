/** N3 S1805: the public puzzle of the day for /gym (no account; only while Nova Daily is on AND selling is on). POST { answer } = graded on the server, 30 an hour per address. */
import { NextRequest } from 'next/server'
import { errorResponse, successResponse } from '@/lib/api-response'
import { rateLimit, HOUR } from '@/lib/rate-limit-db'
import { clientIpFrom } from '@/lib/http/client-ip'
import { publicAnswer, publicPuzzle } from '@/lib/daily/sales'

export async function GET() {
  return successResponse(await publicPuzzle())
}

export async function POST(req: NextRequest) {
  const ip = clientIpFrom(req.headers) ?? 'unknown'
  if (!(await rateLimit(`gym:${ip}`, 30, HOUR)).ok) return errorResponse('RATE_LIMITED', 'Too many tries — come back later · محاولات كتير — ارجع بعدين', 429)
  const b = await req.json().catch(() => ({})) as { answer?: unknown }
  const r = await publicAnswer(b.answer)
  return r ? successResponse(r) : errorResponse('CLOSED', 'Not open now · مش متاح دلوقتي', 409)
}
