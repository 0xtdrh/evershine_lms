/**
 * GET /api/dashboard/lead-counts — Returns pending counts for all 3 tracks
 *
 * Who: whoever may open the website requests (admissions:read). The front desk gets the requests number only;
 * admissions and job applications are for the admins.
 * WHY single endpoint: The sidebar needs all 3 badge counts on every page.
 * One query is cheaper than three separate requests (waterfall avoidance).
 */

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import type { Role } from '@prisma/client'

export async function GET(_request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  const role = session.user.role as Role
  if (!checkPermission(role, 'admissions', 'read')) return errors.forbidden()
  const admin = ['SUPER_ADMIN', 'ADMIN'].includes(role)

  // Parallel count queries — all three in a single roundtrip
  const [newInquiries, pendingAdmissions, pendingStaffApps] = await Promise.all([
    prisma.landingInquiry.count({ where: { status: 'NEW' } }),
    admin ? prisma.admissionRequest.count({ where: { status: 'PENDING' } }) : 0,
    admin ? prisma.staffApplicationRequest.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } } }) : 0,
  ])

  return successResponse({
    inquiries: newInquiries,
    admissions: pendingAdmissions,
    staffApplications: pendingStaffApps,
  })
}
