/** 6-7-أ: GET — gift courses each child may open (and the ones opened, with progress + reward code) · POST { person, levelId } — open it. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { familyGifts, giftRewards, openGift } from '@/lib/recorded/gift-engine'
import { fail } from '@/lib/guarantee/http'

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  try {
    await giftRewards(f.guardian.id).catch(() => null)
    return successResponse(await familyGifts(f.guardian.id))
  } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  try {
    const v = z.object({ person: z.string().min(3).max(60), levelId: z.string().min(5).max(40) }).parse(await req.json())
    if (v.person.startsWith('s:')) {
      const { parentMay } = await import('@/lib/family/access')
      if (!(await parentMay(f.session.user.id, v.person.slice(2), 'REQUESTS'))) return errors.forbidden()
    }
    return successResponse(await openGift(f.guardian.id, v.person, v.levelId))
  } catch (e) { return fail(e) }
}
