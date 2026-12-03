/** Item 8-أ: start (or reopen) the live lesson of a group. POST { groupId, sessionId } — the group's instructor / managers. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { listLives, startLive } from '@/lib/live/engine'
import { checkPermission } from '@/lib/rbac'
import { errors } from '@/lib/api-response'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    const v = z.object({ groupId: z.string().max(40), sessionId: z.string().max(40) }).parse(await request.json())
    return successResponse(await startLive({ id: session!.user.id, role: session!.user.role as string, campusId: (session!.user as { campusId?: string | null }).campusId ?? null }, v.groupId, v.sessionId))
  } catch (e) { return liveFail(e) }
}

/** S224 pilot: the recent live lessons (managers of the places: learning_followup:approve). ?days=30 */
export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'learning_followup', 'approve')) return errors.forbidden()
  try { return successResponse(await listLives({ id: session!.user.id, role: session!.user.role as string }, Number(request.nextUrl.searchParams.get('days')) || 30)) } catch (e) { return liveFail(e) }
}
