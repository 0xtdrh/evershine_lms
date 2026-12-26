/** GET /api/partner-portal/receipts/<paymentId> — S2421: one payment's receipt (money the partner paid) or «received» slip, for printing. The manager only. */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { moneyAllowed } from '@/lib/partner-portal/money'
import { paymentSlip } from '@/lib/partner-portal/receipts'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!(await moneyAllowed(ctx)) || ctx.demo) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const slip = await paymentSlip((await params).id, ctx.partnerId, ctx.places)
  if (!slip) return errors.notFound('Receipt')
  await portalLog(ctx, 'RECEIPT', slip.number ?? slip.id)
  return successResponse(slip)
}
