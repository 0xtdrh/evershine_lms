/**
 * S1331: the event guest's passport, opened by a secret link without a sign-in. GET = the page (?seen=1 counts the opening);
 * POST { action } = play / alive / progress / answer / course / trial / call / rate. Rate-limited per address and per passport.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { fail } from '@/lib/events/http'
import * as gp from '@/lib/events/guest-passport'
import { VideoError } from '@/lib/videos/engine'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string }> }
const answer = (e: unknown) => (e instanceof VideoError ? errorResponse(e.code ?? 'VIDEO', e.message, e.status) : fail(e))

export async function GET(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`guest-pass:ip:${requestIp(req)}`, 200, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return successResponse(await gp.passportPage((await params).token, { count: req.nextUrl.searchParams.get('seen') === '1' })) } catch (e) { return fail(e) }
}

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('play'), device: z.string().min(1).max(64) }),
  z.object({ action: z.literal('alive'), view: z.string().max(80), end: z.boolean().optional() }),
  z.object({ action: z.literal('progress'), pct: z.number().min(0).max(100) }),
  z.object({ action: z.literal('answer'), item: z.string().max(40), answer: z.union([z.string().max(200), z.boolean()]) }),
  z.object({ action: z.literal('course') }),
  z.object({ action: z.literal('trial') }),
  z.object({ action: z.literal('call') }),
  z.object({ action: z.literal('rate'), rating: z.number().int().min(1).max(5), note: z.string().max(300).nullish() }),
])
/** The player speaks often (alive / progress); everything else is a person pressing a button. */
const OFTEN = ['alive', 'progress']

export async function POST(req: NextRequest, { params }: P) {
  const { token } = await params
  // sendBeacon (the player closing) sends plain text
  const raw = await req.text().catch(() => '')
  let json: unknown = null
  try { json = JSON.parse(raw) } catch { /* refused below */ }
  const v = schema.safeParse(json)
  if (!v.success) return errors.validation(v.error)
  const often = OFTEN.includes(v.data.action)
  const limited = await rateLimit(`guest-pass-${often ? 'often' : 'act'}:ip:${requestIp(req)}`, often ? 2000 : 120, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try {
    switch (v.data.action) {
      case 'play': return successResponse(await gp.playGift(token, { device: v.data.device, ip: requestIp(req), userAgent: req.headers.get('user-agent') }))
      case 'alive': await gp.giftAlive(token, v.data.view, !!v.data.end); return successResponse({ ok: true })
      case 'progress': return successResponse(await gp.giftProgress(token, v.data.pct))
      case 'answer': return successResponse(await gp.giftAnswer(token, v.data.item, v.data.answer))
      case 'course': return successResponse(await gp.askGiftCourse(token))
      case 'trial': return successResponse(await gp.askTeam(token, 'TRIAL'))
      case 'call': return successResponse(await gp.askTeam(token, 'CALL'))
      case 'rate': await gp.ratePassport(token, { rating: v.data.rating, note: v.data.note ?? null }); return successResponse({ ok: true })
    }
  } catch (e) { return answer(e) }
}
