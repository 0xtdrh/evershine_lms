/**
 * 6-1 forms — the public side (no login needed unless the form says so):
 *   GET  = the form (the last published version), open / closed, places left, the signed-in family data (S127)
 *   POST = send an answer. Rate-limited per IP; a hidden «website» field catches bots (answered «sent», nothing kept).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { formEvent, openForm, submitForm } from '@/lib/forms/engine'
import { sourceOf } from '@/lib/forms/rules'
import { fail } from '@/lib/forms/http'
import { publicOrigin } from '@/lib/http/origin'

async function viewer() {
  const s = await auth().catch(() => null)
  return s?.user ? { userId: s.user.id as string, role: s.user.role as string } : null
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try { return successResponse(await openForm((await params).slug, await viewer())) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const ip = requestIp(req)
  const limited = await rateLimit(`form-send:ip:${ip}`, 20, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const body = (await req.json().catch(() => null)) as { answers?: Record<string, unknown>; website?: string; session?: string; q?: Record<string, string>; visit?: string } | null
  if (!body || typeof body.answers !== 'object' || body.answers === null) return errors.badRequest('No answers · مفيش إجابات')
  if (body.website) return createdResponse({ id: null, status: 'NEW' }, 'Sent')
  try {
    const slug = (await params).slug
    const src = sourceOf(body.q ?? {})
    const r = await submitForm(slug, { answers: body.answers }, {
      viewer: await viewer(), ip: ip === 'unknown' ? null : ip, userAgent: req.headers.get('user-agent'),
      ...src, visitId: typeof body.visit === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(body.visit) ? body.visit : null,
      origin: publicOrigin(req.headers, req.nextUrl.origin, process.env), lang: req.cookies.get('tn-lang')?.value === 'en' ? 'en' : 'ar',
    })
    if (body.session) await formEvent(slug, body.session, 'SUBMIT', 99, src.source)
    return createdResponse(r, 'Sent')
  } catch (e) { return fail(e) }
}
