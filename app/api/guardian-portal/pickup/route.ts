/**
 * S638 «who collects him» for the family (REQUESTS area, X13). GET ?studentId= → people + «may leave alone».
 * POST ?studentId= { name, relation, phone, photo?: data URL } → add (≤ 4). PUT ?studentId= { walksAlone } (only above
 * the pickup age). DELETE ?studentId=&personId= → remove (kept in history).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { familyCardUser } from '@/lib/cards/family-http'
import { rateLimit } from '@/lib/rate-limit-db'
import { personSchema } from '@/lib/pickup/rules'
import { addPerson, familyPickup, mayChangePickup, PICKUP_PHOTO_MAX, removePerson, setWalksAlone } from '@/lib/pickup/engine'
import { pickupError } from '@/lib/pickup/http'

export const dynamic = 'force-dynamic'
const sid = (r: NextRequest) => r.nextUrl.searchParams.get('studentId')

export async function GET(request: NextRequest) {
  const f = await familyCardUser(sid(request))
  if ('error' in f) return f.error
  try { return successResponse(await familyPickup(f.studentId)) } catch (e) { return pickupError(e) }
}

export async function POST(request: NextRequest) {
  const f = await familyCardUser(sid(request))
  if ('error' in f) return f.error
  const text = await request.text().catch(() => '')
  if (text.length > PICKUP_PHOTO_MAX * 1.4 + 2000) return errors.badRequest('Photo too big · الصورة كبيرة')
  let body: unknown = null
  try { body = JSON.parse(text) } catch { return errors.badRequest('Bad request') }
  const p = personSchema.extend({ photo: z.string().max(Math.ceil(PICKUP_PHOTO_MAX * 1.4) + 100).nullish() }).safeParse(body)
  if (!p.success) return errors.validation(p.error)
  const rl = await rateLimit(`pickup-add:${f.userId}`, 20, 24 * 3600_000)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  const m = p.data.photo?.match(/^data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)$/)
  if (p.data.photo && !m) return errors.badRequest('Bad photo · الصورة مش مظبوطة')
  const bytes = m ? new Uint8Array(Buffer.from(m[1], 'base64')) : null
  try { await mayChangePickup(f.userId, f.studentId); return successResponse(await addPerson(f.userId, f.studentId, { name: p.data.name, relation: p.data.relation, phone: p.data.phone }, bytes)) } catch (e) { return pickupError(e) }
}

export async function PUT(request: NextRequest) {
  const f = await familyCardUser(sid(request))
  if ('error' in f) return f.error
  const p = z.object({ walksAlone: z.boolean() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try { await mayChangePickup(f.userId, f.studentId); return successResponse(await setWalksAlone(f.studentId, p.data.walksAlone)) } catch (e) { return pickupError(e) }
}

export async function DELETE(request: NextRequest) {
  const f = await familyCardUser(sid(request))
  if ('error' in f) return f.error
  const personId = request.nextUrl.searchParams.get('personId')
  if (!personId) return errors.badRequest('personId')
  try { await mayChangePickup(f.userId, f.studentId); return successResponse(await removePerson(f.studentId, personId)) } catch (e) { return pickupError(e) }
}
