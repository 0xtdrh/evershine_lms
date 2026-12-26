/** PATCH /api/payment-voids/[id] { action: 'approve' | 'reject', note? } — approve: payment_voids:approve, never your own request; reject: an approver, or the person who asked (withdraw). */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { canSeeInvoice } from '@/lib/places/server'
import { approveVoid, rejectVoid } from '@/lib/payments/void'
import { ApprovalError, decisionGate } from '@/lib/approvals/engine'
import { withMonthLock } from '@/lib/month-close/with-lock'

export const dynamic = 'force-dynamic'
const body = z.object({ action: z.enum(['approve', 'reject']), note: z.string().trim().max(500).optional().nullable() })

async function PATCH_(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { id } = await params
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const v = await prisma.paymentVoid.findUnique({ where: { id }, select: { invoiceId: true, amount: true, status: true, requestedById: true } })
  if (!v) return errors.notFound('Request')
  if (!(await canSeeInvoice(session.user, v.invoiceId))) return errors.forbidden()
  const who = { id: session.user.id, role: session.user.role }
  // S2683: within his limit; taking back your own request is always yours
  if (v.status === 'PENDING' && v.requestedById !== who.id && checkPermission(who.role, 'payment_voids', 'approve')) try { await decisionGate(who, { power: 'payment_voids:approve', kind: 'VOID', amount: parsed.data.action === 'approve' ? Number(v.amount) : 0, entityType: 'PaymentVoid', entityId: id }) } catch (e) { if (e instanceof ApprovalError) return errorResponse(e.code, e.message, e.status); throw e }
  const r = parsed.data.action === 'approve' ? await approveVoid(id, who, parsed.data.note) : await rejectVoid(id, who, parsed.data.note)
  if (r.ok === false) return errorResponse(r.code ?? 'VOID_REFUSED', r.message, r.status)
  return successResponse(r)
}
export const PATCH = withMonthLock(PATCH_)
