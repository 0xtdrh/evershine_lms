/** 9-ج: GET ?months= — students per school / branch, new students per month, schools with nobody (students:read, places-limited). */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { schoolStats } from '@/lib/schools/engine'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  // NB46 (owner 15/12): school numbers are sales data → the CRM team only (instructors and accountants are refused)
  const denied = requirePermission(session.user.role as Role, 'students', 'read') ?? requirePermission(session.user.role as Role, 'crm', 'read')
  if (denied) return denied
  const months = Math.min(24, Math.max(1, Number(req.nextUrl.searchParams.get('months')) || 6))
  return successResponse(await schoolStats(session.user, months, req.nextUrl.searchParams.get('city')))
}
