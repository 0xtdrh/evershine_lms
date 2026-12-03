/** Item 8-أ: start (or reopen) the live lesson of a group. POST { groupId, sessionId } — the group's instructor / managers. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { startLive } from '@/lib/live/engine'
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
