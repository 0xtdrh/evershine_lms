/**
 * GET /api/settings/rules-summary — S1014 the four rule kinds in one line each (company rule + how many narrower ones),
 * and 947 `started`: the company already has a paid invoice or a student in a group → the «Initial setup» card hides.
 * platform_settings:update (the people who change these rules).
 */

import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { rulesSummary } from '@/lib/settings/rules-summary'
import { DEFAULT_HOLD_HOURS } from '@/lib/bookings/rules'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'platform_settings', 'update')
  if (denied) return denied
  const [groups, refunds, excuses, booking, paid, enrolled] = await Promise.all([
    prisma.groupPolicy.findMany({ select: { scopeType: true, scopeId: true, entry: true, minStudents: true } }),
    prisma.refundRule.findMany({ select: { scopeType: true, allowed: true, adminFeeType: true, adminFeeValue: true } }),
    prisma.excuseRule.findMany({ select: { scopeType: true, autoApprove: true, daysAfter: true } }),
    prisma.bookingRule.findMany({ select: { scopeType: true, confirm: true, holdHours: true } }),
    prisma.feePayment.count({ take: 1 }),
    prisma.studentEnrollment.count({ where: { status: 'ACTIVE' }, take: 1 }),
  ])
  const lines = rulesSummary({ groups, refunds: refunds.map((r) => ({ ...r, adminFeeValue: Number(r.adminFeeValue) })), excuses, booking }, DEFAULT_HOLD_HOURS)
  return successResponse({ lines, started: paid > 0 || enrolled > 0 })
}
