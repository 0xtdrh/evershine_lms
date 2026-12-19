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
  // د3: a family (or a student: his family, for himself) takes it FOR one child → kept on the child
  const fam = s?.user ? await (await import('@/lib/tests/path')).testFamilyOf({ id: s.user.id as string, role: s.user.role as string }) : null
  const v = fam?.ownKey && !parsed.data.person ? { ...parsed.data, person: fam.ownKey } : parsed.data
  if (fam?.ownKey && v.person !== fam.ownKey) return errors.forbidden('A student takes it for himself · الطالب يعمله لنفسه بس')
  // S1331: from an event guest's passport (?gp=<secret link>) the try is kept on that child, without a sign-in
  const gp = !fam && parsed.data.gp ? await (await import('@/lib/events/guest-passport')).testPersonOf(parsed.data.gp).catch(() => null) : null
  if (parsed.data.gp && !fam && !gp) return errors.notFound('This page was not found or its time ended · الصفحة دي مش موجودة أو وقتها خلص')
  const input = gp ? { ...v, person: gp.person } : v
  try { return createdResponse(await startTest((await params).slug, input as never, { ip: ip === 'unknown' ? null : ip, guardianId: fam?.guardianId ?? gp?.guardianId ?? null })) } catch (e) { return fail(e) }
}
