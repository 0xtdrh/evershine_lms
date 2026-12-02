/** 6-8: POST { sid, step, phone?, name?, source?, mode? } — how far a visitor went in the 3 steps (funnel + follow-up). Rate-limited. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { trackStep } from '@/lib/register/funnel'

const schema = z.object({ sid: z.string().min(8).max(40).regex(/^[A-Za-z0-9_-]+$/), step: z.number().int().min(1).max(3), phone: z.string().max(30).nullish(), name: z.string().max(120).nullish(), source: z.string().max(40).nullish(), mode: z.enum(['PUBLIC', 'FAMILY', 'STAFF']).nullish() })

export async function POST(req: NextRequest) {
  const limited = await rateLimit(`register-progress:ip:${requestIp(req)}`, 300, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { await trackStep(parsed.data.sid, parsed.data.step, parsed.data); return successResponse({ ok: true }) } catch { return errors.internal() }
}
