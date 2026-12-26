/**
 * GET /api/audit-log?type&userId&entityId&from&to&action&cursor — 2026-10-18 change log: who changed what and when
 * (old → new value). audit_logs:read; someone without every place sees only changes made by people in their places.
 */

import { staffNames } from '@/lib/contacts/contact-log'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { PAY_ENTITIES, hideInChanges } from '@/lib/sensitive/audit-view'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { auditActorIds } from '@/lib/audit/visible'
import { AUDITED_MODELS } from '@/lib/audit/auto'
import { isDay } from '@/lib/http/query'
import { changedEnrollments, namedChanges } from '@/lib/attendance/old-date'
import { personValues, withPeople } from '@/lib/audit/people'

export const dynamic = 'force-dynamic'
// a REAL day only: «2026-99-99» passed the old pattern and crashed the page (night hunt 7/12)
const DATE = { test: isDay }
const PAGE = 50

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'audit_logs', 'read')) return errors.forbidden()
  const sp = request.nextUrl.searchParams
  const ids = await auditActorIds({ id: session.user.id, role })
  const from = DATE.test(sp.get('from') ?? '') ? new Date(`${sp.get('from')}T00:00:00.000Z`) : null
  const to = DATE.test(sp.get('to') ?? '') ? new Date(new Date(`${sp.get('to')}T00:00:00.000Z`).getTime() + 86_400_000) : null
  // security night 25/12: a branch manager may not open the salaries page, but read every slip's amounts here
  const seesPay = checkPermission(role, 'salaries', 'read')
  const where = {
    ...(seesPay ? {} : { NOT: { entityType: { in: PAY_ENTITIES } } }),
    ...(sp.get('type') ? { entityType: sp.get('type')! } : {}),
    ...(sp.get('entityId') ? { entityId: sp.get('entityId')! } : {}),
    ...(sp.get('action') ? { action: sp.get('action')! } : {}),
    ...(from || to ? { timestamp: { ...(from && { gte: from }), ...(to && { lt: to }) } } : {}),
    ...(sp.get('userId') ? { userId: ids && !ids.includes(sp.get('userId')!) ? '__none__' : sp.get('userId')! } : ids ? { userId: { in: ids.length ? ids : ['__none__'] } } : {}),
  }
  const cursor = sp.get('cursor')
  const rows = await prisma.auditLog.findMany({
    where, orderBy: [{ timestamp: 'desc' }, { id: 'desc' }], take: PAGE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: { id: true, timestamp: true, action: true, entityType: true, entityId: true, changes: true, userId: true, user: { select: { displayName: true, email: true, role: true } } },
  })
  const more = rows.length > PAGE
  // S1336 (owner 18/12): fields that point at a person (approvedById, createdById, receivedBy…) show the name, not the id
  const personIds = rows.flatMap((r) => personValues(r.changes))
  const names = await staffNames([...new Set([...rows.map((r) => r.userId).filter((x): x is string => !!x), ...personIds])])
  const enrolled = [...new Set(rows.flatMap((r) => changedEnrollments(r.changes)))]
  const students = new Map((enrolled.length
    ? await prisma.studentEnrollment.findMany({ where: { id: { in: enrolled } }, select: { id: true, student: { select: { firstName: true, lastName: true, registrationNumber: true } } } })
    : []).map((e) => [e.id, `${e.student.firstName} ${e.student.lastName} (${e.student.registrationNumber})`]))
  return successResponse({
    rows: rows.slice(0, PAGE).map((r) => ({ id: r.id, at: r.timestamp, action: r.action, entityType: r.entityType, entityId: r.entityId, changes: hideInChanges(withPeople(namedChanges(r.changes, students), names), { medical: false, phones: false, money: false, pay: !seesPay }) as typeof r.changes, userId: r.userId, who: (r.userId ? names.get(r.userId) : null) || r.user?.displayName || r.user?.email || '—', whoRole: r.user?.role ?? null })),
    next: more ? rows[PAGE - 1].id : null,
    types: [...AUDITED_MODELS].sort(),
  })
}

