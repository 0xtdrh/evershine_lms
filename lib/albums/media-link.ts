/** S2666 (owner 25/12): the link of an album photo lives one hour and opens only for somebody signed in; the storage address never leaves the server. */
import { createHmac, timingSafeEqual } from 'crypto'
import { signingSecret } from '@/lib/security/secret'

export const PHOTO_LINK_MINUTES = 60
/** STAFF = our own people (they also see waiting photos); OUT = family / partner: consent is read again when it opens. */
export type LinkFor = 'STAFF' | 'OUT'
const sign = (body: string) => createHmac('sha256', signingSecret()).update(`album:${body}`).digest('base64url').slice(0, 32)

export function photoLink(photoId: string, who: LinkFor, now = Date.now()) {
  // the same address inside one quarter of an hour, so the browser does not load the same photo twice
  const step = 15 * 60_000, exp = Math.floor(now / step) * step + PHOTO_LINK_MINUTES * 60_000
  const body = `${photoId}.${who}.${exp.toString(36)}`
  return `/api/albums/media/${body}.${sign(body)}`
}
export function readPhotoToken(token: string, now = Date.now()): { id: string; who: LinkFor } | null {
  const [id, who, exp, mac] = token.split('.')
  if (!id || !exp || !mac || (who !== 'STAFF' && who !== 'OUT')) return null
  const want = Buffer.from(sign(`${id}.${who}.${exp}`)), got = Buffer.from(mac)
  if (want.length !== got.length || !timingSafeEqual(want, got) || parseInt(exp, 36) < now) return null
  return { id, who }
}
