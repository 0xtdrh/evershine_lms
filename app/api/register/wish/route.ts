/**
 * Registration د4 S425 «when suits you?»: GET — the family's open / matched wishes; POST { person, slug, campusId?, days, band }
 * — a signed-in family asks for a time (one open wish per child + level; a fitting group is announced at once).
 */
import { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { wishSchema } from '@/lib/register/wish'
import { familyWishes, saveWish } from '@/lib/register/wish-engine'
import { fail, who } from '@/lib/register/http'

export async function GET() {
  const w = await who()
  if (w.error) return w.error
  if (w.who!.kind !== 'FAMILY') return errors.forbidden()
  try { return successResponse(await familyWishes(w.who!.guardianId)) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const w = await who()
  if (w.error) return w.error
  if (w.who!.kind !== 'FAMILY') return errors.forbidden()
  const parsed = wishSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { return createdResponse(await saveWish(w.who!.guardianId, parsed.data)) } catch (e) { return fail(e) }
}
