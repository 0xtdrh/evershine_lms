/** Batch B (owner 5/12): POST {guardianId, amount, method, remarks?} — one payment for the family, split oldest first (fees:update). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { createdResponse, errorResponse, errors } from '@/lib/api-response'
import { canSeeInvoice, canSeeStudent } from '@/lib/places/server'
import { isActivePaymentMethod } from '@/lib/fees/payment-settings'
import { payFamily, FamilyInvoiceError } from '@/lib/family-invoice/engine'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

const schema = z.object({ guardianId: z.string().min(5).max(40), amount: z.number().positive().max(10_000_000), method: z.string().trim().min(1).max(50), remarks: z.string().trim().max(300).nullish() })

async function POST_(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'fees', 'update')) return errors.forbidden()
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  if (!(await isActivePaymentMethod(p.data.method))) return errorResponse('BAD_METHOD', 'Choose a payment method from the list · اختار طريقة دفع من القايمة', 400)
  try {
    const r = await payFamily(p.data.guardianId, { amount: p.data.amount, method: p.data.method, receivedBy: session.user.id as string, remarks: p.data.remarks ?? null }, (id) => canSeeStudent(session.user, id))
    return createdResponse(r, `Paid ${r.paid} EGP · اتدفع ${r.paid} ج.م`)
  } catch (e) {
    if (e instanceof FamilyInvoiceError) return errorResponse(e.code, e.message, e.status)
    console.error('[FAMILY_PAY]', e)
    return errors.internal()
  }
}

export const POST = withOnce(withMonthLock(POST_), async ({ user, answer }) => {
  if (!checkPermission(user.role, 'fees', 'update')) return false
  for (const p of (answer?.data?.payments ?? []) as { invoiceId: string }[]) if (!(await canSeeInvoice(user, p.invoiceId))) return false
  return true
})
