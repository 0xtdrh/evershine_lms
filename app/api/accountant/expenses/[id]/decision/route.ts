/** POST /api/accountant/expenses/[id]/decision — { approve: boolean, reason? } (owner 7/12: a big expense waits for a second person). */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { decideExpense, ExpenseDecisionError } from '@/lib/expenses/approval'
import { withMonthLock } from '@/lib/month-close/with-lock'

const schema = z.object({ approve: z.boolean(), reason: z.string().max(300).optional().nullable() })

async function POST_(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role, 'expenses', 'approve')) return errors.forbidden()
  const { id } = await params
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    const r = await decideExpense(session.user as never, id, parsed.data.approve, parsed.data.reason)
    return successResponse(r, r.approved ? 'Approved · اتوافق عليه' : r.putBack ? 'The edit was refused, the expense is as it was · التعديل اترفض والمصروف رجع زي ما كان' : 'Rejected · اترفض')
  } catch (err) {
    if (err instanceof ExpenseDecisionError) return errorResponse(err.status === 404 ? 'NOT_FOUND' : err.status === 403 ? 'FORBIDDEN' : err.status === 400 ? 'BAD_REQUEST' : 'CONFLICT', err.message, err.status)
    throw err
  }
}

// a03: a decision on an expense dated in a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
