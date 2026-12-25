/** S2493: a partner person adds photos of his own class. GET ?date= = who came and who agreed · POST { action: 'sign', date } | the photo. Our manager always checks it first. */
import type { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { portalAdd, portalAlbum, portalSign } from '@/lib/albums/engine'
import { failed } from '@/lib/albums/http'

type Ctx = { params: Promise<{ groupId: string }> }

export async function GET(request: NextRequest, { params }: Ctx) {
  const { ctx, error } = await ask(request)
  if (error) return error
  try { return successResponse(await portalAlbum(ctx, (await params).groupId, request.nextUrl.searchParams.get('date'))) } catch (e) { return failed(e) }
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { ctx, error } = await ask(request)
  if (error) return error
  const rl = await rateLimit(`pp-album:${ctx.userId}`, 60, 10 * MINUTE)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  const { groupId } = await params, body = (await request.json().catch(() => null)) as { action?: string; date?: string } | null
  try {
    if (body?.action === 'sign') return successResponse(await portalSign(ctx, groupId, String(body.date ?? '')))
    const r = await portalAdd(ctx, groupId, body)
    await portalLog(ctx, 'ALBUM_ADD', groupId)
    return createdResponse(r)
  } catch (e) { return failed(e) }
}
