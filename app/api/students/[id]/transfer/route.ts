/**
 * Move a student to another group (docs/design-student-transfer.md).
 *
 * GET  /api/students/[id]/transfer?from=<groupId>&to=<groupId>  -> preview (money + discounts to decide)
 * GET  /api/students/[id]/transfer                              -> this student's transfer history
 * POST /api/students/[id]/transfer  { fromClassSectionId, toClassSectionId, creditTo, discountDecisions, reason? }
 */

import { childClash, clashAnswer } from '@/lib/schedule/clash'
import { canSeeGroup } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { requireSession, requirePermission, campusScope } from '@/lib/academic/api-helpers'
import { executeTransfer, listTransfers, previewTransfer, type ExecuteTransferInput } from '@/lib/groups/transfer'
import { withMonthLock } from '@/lib/month-close/with-lock'

async function outsideCampus(user: { id: string; role: string }, groupIds: string[]) {
  for (const g of new Set(groupIds)) if (!(await canSeeGroup(user, g))) return true
  return false
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'group_transfers', 'read')
  if (denied) return denied
  const { id } = await params
  // security probe 4/12: only a student of the person's places
  if (!(await (await import('@/lib/places/server')).canSeeStudent(session.user, id))) return errors.forbidden()

  const sp = new URL(request.url).searchParams
  const from = sp.get('from')
  const to = sp.get('to')
  if (!from || !to) return successResponse(await listTransfers(id))

  if (await outsideCampus(session.user, [from, to])) return errors.forbidden('That group is in another branch')
  const r = await previewTransfer(id, from, to)
  if ('message' in r) return errorFor(r.status, r.message)
  return successResponse(r.preview)
}

const bodySchema = z.object({
  fromClassSectionId: z.string().min(1),
  toClassSectionId: z.string().min(1),
  creditTo: z.enum(['NEW_INVOICE', 'WALLET']),
  discountDecisions: z.array(z.object({ assignmentId: z.string().min(1), action: z.enum(['MOVE', 'KEEP', 'END']) })).default([]),
  reason: z.string().trim().max(500).optional().nullable(),
  overrideCapacity: z.boolean().optional(),
  goAhead: z.boolean().optional(),
})

async function POST_(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'group_transfers', 'create')
  if (denied) return denied
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const d = parsed.data

  if (await outsideCampus(session.user, [d.fromClassSectionId, d.toClassSectionId])) {
    return errors.forbidden('That group is in another branch')
  }
  if (d.overrideCapacity && !checkPermission(role, 'group_capacity', 'approve')) {
    return errors.forbidden('Only someone with the “Group capacity” permission can move a student into a full group')
  }
  const clash = await clashAnswer({ id: session.user.id, role }, await childClash(id, d.toClassSectionId, d.fromClassSectionId), d.goAhead, { entityType: 'ClassSection', entityId: d.toClassSectionId, more: { studentId: id } })
  if (clash) return clash
  const r = await executeTransfer({ ...(d as Omit<ExecuteTransferInput, 'studentId' | 'userId'>), studentId: id, userId: session.user.id })
  if ('message' in r) return errorFor(r.status, r.message)
  return createdResponse(r, 'Student moved to the new group')
}

function errorFor(status: number, message: string) {
  if (status === 404) return errors.notFound(message.replace(/ not found$/, ''))
  if (status === 403) return errors.forbidden(message)
  if (status === 409) return errors.conflict(message)
  return errors.badRequest(message)
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
