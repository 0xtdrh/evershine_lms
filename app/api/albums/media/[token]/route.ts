/** S2666: one album photo / video. The link lives an hour, needs a signed-in person, and reads the consent again; the file comes through us. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { PORTAL_ROLES } from '@/lib/places/rules'
import { photoFile } from '@/lib/albums/engine'
import { readPhotoToken } from '@/lib/albums/media-link'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const t = readPhotoToken((await params).token)
  if (!t) return errors.forbidden('This link has ended: open the album again · اللينك انتهى: افتح الألبوم تاني')
  const outside = session.user.role === 'PARTNER' || (PORTAL_ROLES as readonly string[]).includes(session.user.role)
  if (t.who === 'STAFF' && outside) return errors.forbidden()
  const src = await photoFile(t.id, t.who)
  if (!src) return errors.notFound('Photo')
  const range = req.headers.get('range')
  const file = await fetch(src, { headers: range ? { range } : {}, signal: AbortSignal.timeout(55_000) }).catch(() => null)
  if (!file?.ok || !file.body) return errors.notFound('Photo')
  const h = new Headers({ 'cache-control': 'private, max-age=900', 'x-content-type-options': 'nosniff' })
  for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges']) { const v = file.headers.get(k); if (v) h.set(k, v) }
  return new Response(file.body, { status: file.status, headers: h })
}
