/**
 * GET /api/audit-logs
 *
 * WHY read-only and admin-only: Audit logs are the system of record for compliance.
 * They must never be mutated or deleted via API.
 */

import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { PAY_ENTITIES, hideInChanges } from '@/lib/sensitive/audit-view'
import { errors, paginatedResponse } from '@/lib/api-response'
import type { Role } from '@prisma/client'
import { auditActorIds } from '@/lib/audit/visible'
import { z } from 'zod'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  userId: z.string().cuid().optional(),
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  action: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
})

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as Role, 'audit_logs', 'read')) return errors.forbidden()

  const { searchParams } = new URL(request.url)
  const parsed = querySchema.safeParse(Object.fromEntries(searchParams))
  if (!parsed.success) return errors.validation(parsed.error)

  const { page, limit, userId, entityType, entityId, action, startDate, endDate } = parsed.data

  // security night 25/12: like /api/audit-log — someone limited to places reads only his places' people
  const ids = await auditActorIds({ id: session.user.id, role: session.user.role })
  const seesPay = checkPermission(session.user.role as Role, 'salaries', 'read')
  const where = {
    ...(seesPay ? {} : { NOT: { entityType: { in: PAY_ENTITIES } } }),
    ...(ids ? { userId: userId ? (ids.includes(userId) ? userId : '__none__') : { in: ids } } : userId && { userId }),
    ...(entityType && { entityType }),
    ...(entityId && { entityId }),
    ...(action && { action }),
    ...((startDate || endDate) && {
      timestamp: {
        ...(startDate && { gte: new Date(startDate) }),
        ...(endDate && { lte: new Date(endDate) }),
      },
    }),
  }

  const [total, logs] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { timestamp: 'desc' },
      include: {
        user: { select: { email: true, role: true, displayName: true } },
      },
    }),
  ])

  return paginatedResponse(seesPay ? logs : logs.map((l) => ({ ...l, changes: hideInChanges(l.changes, { medical: false, phones: false, money: false, pay: true }) })), { page, limit, total })
}
