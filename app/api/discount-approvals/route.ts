/** S2670: GET = big hand-typed discounts waiting (a manager, his places) · POST { id, yes, note? } = his decision. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { decideDiscount, waitingDiscounts } from '@/lib/discounts/hand-approval'
import { ApprovalError, decisionGate } from '@/lib/approvals/engine'
import { prisma } from '@/lib/prisma'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { canSeeStudent, requestPlaces } from '@/lib/places/server'
import { isStopManager as isManager } from '@/lib/students/stop-rules'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!isManager(session.user.role)) return errors.forbidden()
  return successResponse(await waitingDiscounts(await requestPlaces(session.user)))
}

async function POST_(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!isManager(session.user.role)) return errors.forbidden()
  const p = z.object({ id: z.string().max(40), yes: z.boolean(), note: z.string().trim().max(300).nullish() }).safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const d = p.data.yes ? await prisma.discountApproval.findUnique({ where: { id: p.data.id }, select: { discount: true, subtotal: true, state: true, studentId: true } }) : null
  // S2683: a discount above his own % goes to his manager
  if (d?.state === 'PENDING' && (await canSeeStudent(session.user, d.studentId))) try { await decisionGate(session.user, { power: null, kind: 'DISCOUNT', amount: Number(d.subtotal) > 0 ? Math.round((Number(d.discount) / Number(d.subtotal)) * 1000) / 10 : 0, entityType: 'DiscountApproval', entityId: p.data.id }) } catch (e) { if (e instanceof ApprovalError) return errorResponse(e.code, e.message, e.status); throw e }
  const r = await decideDiscount({ id: session.user.id, role: session.user.role }, p.data.id, p.data.yes, p.data.note || null, { origin: req.nextUrl.origin, cookie: req.headers.get('cookie') ?? '' })
  return 'message' in r ? errorResponse('DISCOUNT', r.message, r.status) : successResponse(null)
}
export const POST = withMonthLock(POST_)
