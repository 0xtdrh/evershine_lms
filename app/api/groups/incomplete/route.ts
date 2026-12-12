/** F15: GET ?campusId= — groups that have not started and are under their minimum, with where they can join now (class_sections:read + group_start:read, places). */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { incompleteGroups } from '@/lib/groups/incomplete'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  // final test M16 (12/12): this list is the office's (start / move / cancel) — an instructor has no group_start permission
  const denied = requirePermission(session.user.role as Role, 'class_sections', 'read') ?? requirePermission(session.user.role as Role, 'group_start', 'read')
  if (denied) return denied
  return successResponse(await incompleteGroups(session.user, req.nextUrl.searchParams.get('campusId')))
}
