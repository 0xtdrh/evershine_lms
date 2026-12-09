/** POST /api/cards/photos/[id] { approve } — 9/12 S631: the branch approves (→ the child's photo) or refuses a family's card photo. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { cardUser } from '@/lib/cards/http'
import { PhotoError, decidePhoto } from '@/lib/cards/phone'
import { canSeeStudent } from '@/lib/places/server'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await cardUser('create')
  if ('error' in u) return u.error
  const p = z.object({ approve: z.boolean() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const { id } = await params
  try { return successResponse(await decidePhoto(u.user.id, id, p.data.approve, (sid) => canSeeStudent(u.user, sid))) } catch (e) {
    if (e instanceof PhotoError) return errorResponse(e.code, e.message, e.code === 'NOT_FOUND' ? 404 : 409)
    throw e
  }
}
