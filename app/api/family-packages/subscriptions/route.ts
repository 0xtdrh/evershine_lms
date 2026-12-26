/**
 * A child and his package (S2740, S2741).
 * POST { studentId, groupId, packageId, plan } — put him on one (from his next invoice when this month is already billed)
 * PATCH { id, action: CHANGE, packageId | null, when: NOW | NEXT } · { id, action: FREE, on }
 */
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { changePackage, setFreeSeat, subscribe } from '@/lib/family-packages/engine'

const id = z.string().min(1).max(40)
const newOne = z.object({ studentId: id, groupId: id, packageId: id, plan: z.enum(['MONTH', 'LEVEL']).default('MONTH') })
const change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('CHANGE'), id, packageId: id.nullable(), when: z.enum(['NOW', 'NEXT']) }),
  z.object({ action: z.literal('FREE'), id, on: z.boolean() }),
])

export async function POST(req: NextRequest) {
  const v = newOne.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const g = await gate('update', { studentId: v.data.studentId, groupId: v.data.groupId })
  if (g.error) return g.error
  if (!(await prisma.studentEnrollment.count({ where: { studentId: v.data.studentId, classSectionId: v.data.groupId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never[] } } }))) return errors.badRequest('He is not in this group · مش في الجروب ده')
  try { return successResponse(await subscribe({ studentId: v.data.studentId!, groupId: v.data.groupId!, packageId: v.data.packageId!, plan: v.data.plan, userId: g.user.id })) } catch (e) { return failure(e) }
}

async function PATCH_(req: NextRequest) {
  const v = change.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const s = await prisma.packageSubscription.findUnique({ where: { id: v.data.id }, select: { studentId: true } })
  if (!s) return errors.notFound('Package')
  // a free seat is money given away: who may open and close packages decides it
  const g = await gate(v.data.action === 'FREE' ? 'approve' : 'update', { studentId: s.studentId })
  if (g.error) return g.error
  try {
    if (v.data.action === 'FREE') { await setFreeSeat(v.data.id, v.data.on); return successResponse({ ok: true }) }
    return successResponse(await changePackage(v.data.id, v.data.packageId, v.data.when, g.user.id))
  } catch (e) { return failure(e) }
}
export const PATCH = withMonthLock(PATCH_)
