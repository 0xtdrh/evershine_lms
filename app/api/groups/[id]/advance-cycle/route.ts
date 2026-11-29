/**
 * POST /api/groups/[id]/advance-cycle
 * Body: { continuingStudentIds: string[], className?: string, sectionName?: string }
 *
 * The manual step that replaces automatic cycle-closing. Only meant to be
 * called once the group's current cycle has reached its last session (the
 * UI shows this button only then, based on /session-progress).
 *
 * What it does:
 * 1. Marks the CURRENT group COMPLETED — its history (attendance, invoices,
 *    financials) stays exactly as it is, untouched.
 * 2. Works out what comes next: same level's next month (if this wasn't the
 *    level's last month), or the next level / next course in the track (if
 *    it was) — or the group is simply done if nothing comes next.
 * 3. Creates a NEW group for that next month/level, campus/batch/shift and
 *    payment settings carried over, with the SAME instructor assigned.
 * 4. Enrolls only the students in continuingStudentIds into the new group,
 *    and generates their first invoice there.
 * 5. Logs the transition on the old group via GroupCycleLog, linking to the
 *    new group's id.
 */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { advanceGroupCycle } from '@/lib/groups/advance'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'class_sections', 'update')
  if (denied) return denied
  const { id } = await params
  let body: unknown
  try {
    body = await request.json()
  } catch {
    body = {}
  }
  return advanceGroupCycle({ ...session.user, role }, id, body)
}
