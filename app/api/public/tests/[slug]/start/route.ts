/** 6-6: POST — start a try (name, child, mobile, age). Returns a token + the questions (TRACK) or the first one (LEVEL). Rate-limited. */
import { NextRequest } from 'next/server'
import { createdResponse, errors } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { auth } from '@/lib/auth'
import { startSchema, startTest } from '@/lib/tests/engine'
import { fail } from '@/lib/tests/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const ip = requestIp(req)
  const limited = await rateLimit(`test-start:ip:${ip}`, 30, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = startSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  if (parsed.data.website) return errors.badRequest('Bad request')
  // a signed-in family: the try goes on its file
  const s = await auth().catch(() => null)
  let guardianId: string | null = null
  if (s?.user && ['PARENT', 'GUARDIAN'].includes(s.user.role as string)) guardianId = (await (await import('@/lib/accounts/engine')).guardianOfUser(s.user.id as string))?.id ?? null
  try { return createdResponse(await startTest((await params).slug, parsed.data as never, { ip: ip === 'unknown' ? null : ip, guardianId })) } catch (e) { return fail(e) }
}
