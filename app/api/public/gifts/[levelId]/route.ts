/**
 * 6-7-أ (S87): POST — a website visitor asks for the gift course: a family account (no password link on the page — staff call and
 * send it), a CRM file and a task. A mobile with an account must sign in and open it from «My children». Rate-limited.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, errors } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { requestGift } from '@/lib/recorded/gift-engine'
import { fail } from '@/lib/guarantee/http'
import { realDay } from '@/lib/validation/day'

const schema = z.object({
  firstName: z.string().trim().min(2).max(60), lastName: z.string().trim().min(2).max(60), phone: z.string().trim().min(8).max(30),
  childName: z.string().trim().min(2).max(60), dob: realDay(), gender: z.enum(['MALE', 'FEMALE']),
  source: z.string().max(40).nullish(), website: z.string().max(200).optional(),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ levelId: string }> }) {
  const limited = await rateLimit(`gift:ip:${requestIp(req)}`, 6, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  if (parsed.data.website) return createdResponse({ ok: true })
  try { return createdResponse(await requestGift((await params).levelId, parsed.data as never)) } catch (e) { return fail(e) }
}
