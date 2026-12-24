/** GET /api/partner-payments/<paymentId>/slip — S2421: staff print of a partner receipt / «received» slip (partner_finance:read). */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { paymentSlip } from '@/lib/partner-portal/receipts'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partner_finance', 'read')
  if (denied) return denied
  const slip = await paymentSlip((await params).id)
  return slip ? successResponse(slip) : errors.notFound('Receipt')
}
