/** S2402: GET ?date= = the photos of one session + who agreed · POST { action: 'sign', date } = upload signature · POST { date, media, … } = add. */
import { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { addPhoto, sessionAlbum, signPhoto } from '@/lib/albums/engine'
import { albumStaff, failed } from '@/lib/albums/http'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, { params }: Ctx) {
  const { error, user } = await albumStaff()
  if (error) return error
  try { return successResponse(await sessionAlbum(user!, (await params).id, req.nextUrl.searchParams.get('date') ?? '')) } catch (e) { return failed(e) }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { error, user } = await albumStaff()
  if (error) return error
  const rl = await rateLimit(`album:${user!.id}`, 120, 10 * MINUTE)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  const { id } = await params, body = (await req.json().catch(() => null)) as { action?: string; date?: string } | null
  try { return body?.action === 'sign' ? successResponse(await signPhoto(user!, id, String(body.date ?? ''))) : createdResponse(await addPhoto(user!, id, body)) } catch (e) { return failed(e) }
}
