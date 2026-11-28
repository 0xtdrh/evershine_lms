/** GET ?s=<studentId>&g=<groupId> — groups of the same level for a CHANGE request, closest to where the student is first. */

import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { requesterRole, studentGroups, suggestGroups } from '@/lib/student-requests/engine'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const s = req.nextUrl.searchParams.get('s') ?? ''
  const g = req.nextUrl.searchParams.get('g') ?? ''
  if (!(await requesterRole(session.user, s))) return errors.forbidden()
  const mine = (await studentGroups(s)).find((x) => x.groupId === g)
  if (!mine?.levelId) return successResponse([])
  return successResponse((await suggestGroups(mine.levelId, mine.position, g)).filter((x) => !x.partner).slice(0, 8))
}
