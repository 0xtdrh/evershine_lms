/** Batch B (owner 5/12): GET — the invoice's instalment parts (staff fees:read in their places, or the family) · PUT — change them by hand (fees:update). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { canSeeInvoice } from '@/lib/places/server'
import { prisma } from '@/lib/prisma'
import { guardianOfUser } from '@/lib/accounts/engine'
import { editSchedule, InstallmentError, scheduleOf } from '@/lib/installments/engine'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { realDay } from '@/lib/validation/day'

async function mayRead(user: { id?: string; role?: string }, invoiceId: string) {
  const role = user.role as string
  if (['PARENT', 'GUARDIAN'].includes(role)) {
    const g = await guardianOfUser(user.id as string)
    return !!g && !!(await prisma.feeInvoice.findFirst({ where: { id: invoiceId, student: { guardians: { some: { id: g.id } } } }, select: { id: true } }))
  }
  if (role === 'STUDENT') {
    const view = await (await import('@/lib/family/student-money')).studentMoneyView(user.id)
    return !!view?.invoices && !!(await prisma.feeInvoice.findFirst({ where: { id: invoiceId, studentId: view.studentId }, select: { id: true } }))
  }
  return checkPermission(role as never, 'fees', 'read') && (await canSeeInvoice(user as never, invoiceId))
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { id } = await params
  if (!(await mayRead(session.user, id))) return errors.forbidden()
  return successResponse(await scheduleOf(id))
}

const schema = z.object({ parts: z.array(z.object({ amount: z.number().positive().max(10_000_000), dueDate: realDay() })).min(1).max(6) })

async function PUT_(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'fees', 'update')) return errors.forbidden()
  const { id } = await params
  if (!(await canSeeInvoice(session.user, id))) return errors.forbidden()
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await editSchedule(id, p.data.parts as never, session.user.id as string), 'Saved · اتحفظ') } catch (e) {
    if (e instanceof InstallmentError) return errorResponse(e.code, e.message, e.status)
    console.error('[INSTALLMENTS_EDIT]', e)
    return errors.internal()
  }
}
export const PUT = withMonthLock(PUT_)
