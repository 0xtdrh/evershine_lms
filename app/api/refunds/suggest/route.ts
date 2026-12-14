/**
 * GET /api/refunds/suggest?invoiceId= — what the system suggests giving back
 * (paid - consumed sessions - admin fee) and whether refunds are allowed here.
 */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { suggestRefund } from '@/lib/refunds/engine'
import { refundCloses } from '@/lib/fees-extra/lock'
import { prisma } from '@/lib/prisma'
import { canSeeInvoice } from '@/lib/places/server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = session.user.role as Role
  if (!checkPermission(role, 'refunds', 'create') && !checkPermission(role, 'refunds', 'approve')) return errors.forbidden()
  const invoiceId = new URL(request.url).searchParams.get('invoiceId')
  if (!invoiceId) return errors.badRequest('invoiceId is required')
  // hunt 8/12: another place's invoice (paid / consumed amounts) stays hidden
  if (!(await canSeeInvoice(session.user as never, invoiceId))) return errors.notFound('Invoice')
  const s = await suggestRefund(invoiceId)
  if (!s) return errors.notFound('Invoice')
  const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { classSectionId: true, paidAmount: true } })
  // S973: a platform fee given back closes the lessons — staff read it before they press; no group = nothing to leave
  return successResponse({ ...s, hasGroup: !!inv?.classSectionId, closesLessons: await refundCloses(invoiceId, Number(inv?.paidAmount ?? 0)) })
}
