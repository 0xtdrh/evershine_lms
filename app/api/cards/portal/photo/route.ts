/** POST /api/cards/portal/photo?studentId= (body = the photo, ≤ 400 KB) — 9/12 S631: the family's photo for the card; the branch approves it first. */
import { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { familyCardUser } from '@/lib/cards/family-http'
import { PHOTO_MAX, PhotoError, sendPhoto } from '@/lib/cards/phone'

/** The body, stopping as soon as it passes `max` bytes (null = too big). */
async function readCapped(request: NextRequest, max: number): Promise<Uint8Array | null> {
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array()
  const parts: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.length
    if (n > max) { await reader.cancel().catch(() => {}); return null }
    parts.push(value)
  }
  const out = new Uint8Array(n)
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export async function POST(request: NextRequest) {
  const f = await familyCardUser(request.nextUrl.searchParams.get('studentId'))
  if ('error' in f) return f.error
  const rl = await rateLimit(`card-photo:${f.userId}`, 10, 24 * HOUR)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  const len = Number(request.headers.get('content-length') ?? 0)
  if (len > PHOTO_MAX) return errorResponse('TOO_BIG', 'The photo is too big (400 KB at most) · الصورة كبيرة (400 KB بالكتير)', 413)
  const bytes = await readCapped(request, PHOTO_MAX + 1)
  if (!bytes) return errorResponse('TOO_BIG', 'The photo is too big (400 KB at most) · الصورة كبيرة (400 KB بالكتير)', 413)
  try { return successResponse(await sendPhoto(f.userId, f.studentId, bytes), 'Sent to the branch · اتبعتت للفرع') } catch (e) {
    if (e instanceof PhotoError) return errorResponse(e.code, e.message, 400)
    throw e
  }
}
