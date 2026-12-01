/**
 * 6-1-ب: POST — a website visitor registers (family account WITHOUT a password link on the page: staff call first and
 * send it, owner rule 1/12) + one booking per child. A mobile that already has an account must sign in. Rate-limited.
 */
import { NextRequest } from 'next/server'
import { createdResponse, errors } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { registerSchema } from '@/lib/register/rules'
import { register } from '@/lib/register/engine'
import { fail } from '@/lib/register/http'

export async function POST(req: NextRequest) {
  const limited = await rateLimit(`register:ip:${requestIp(req)}`, 8, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = registerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  if (parsed.data.website) return createdResponse({ ok: true })
  if (parsed.data.children.some((c) => c.person) || parsed.data.guardianId) return errors.forbidden()
  try { return createdResponse(await register({ kind: 'PUBLIC' }, parsed.data)) } catch (e) { return fail(e) }
}
