/** GET ?months= — frozen / stopped / came back shares by reason (student_requests:read, places-limited). */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestReport } from '@/lib/student-requests/engine'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'student_requests', 'read')
  if (denied) return denied
  const months = Math.min(24, Math.max(1, Number(req.nextUrl.searchParams.get('months')) || 6))
  return successResponse(await requestReport(session.user, months))
}
