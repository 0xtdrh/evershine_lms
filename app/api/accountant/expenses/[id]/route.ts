/**
 * GET    /api/accountant/expenses/[id]
 * PATCH  /api/accountant/expenses/[id]
 * DELETE /api/accountant/expenses/[id] (Soft delete)
 */

import { resolveExpenseCategory } from '@/lib/treasury/expense-category'
import { allowsCampus } from '@/lib/places/rules'
import { loadPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { updateExpenseSchema } from '@/lib/validation/expense'
import { getExpenseColumnSupport, isExpensePaymentColumnMissingError } from '@/lib/accounting/expense-columns'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { getTreasurySettings } from '@/lib/treasury/engine'
import { EXPENSE_CHECKED, expenseChanges, expenseWaitKind } from '@/lib/treasury/rules'
import { movePaidFrom } from '@/lib/treasury/paid-from'
import { announcePendingExpense, weekTotalOf } from '@/lib/expenses/approval'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role, 'expenses', 'read')) {
    return errors.forbidden()
  }

  const { id } = await params

  const supportedColumns = await getExpenseColumnSupport()
  const expense = await prisma.expense.findUnique({
    where: { id, isDeleted: false },
    select: {
      id: true,
      title: true,
      description: true,
      amount: true,
      category: true,
      date: true,
      campusId: true,
      receiptUrl: true,
      notes: true,
      ...(supportedColumns.paymentSource ? { paymentSource: true } : {}),
      ...(supportedColumns.paymentReference ? { paymentReference: true } : {}),
      recordedBy: true,
      isApproved: true,
      approvedBy: true,
      waitKind: true,
      beforeEdit: true,
      isDeleted: true,
      createdAt: true,
      updatedAt: true,
      accountant: { select: { firstName: true, lastName: true } },
      recordedByUser: { select: { email: true } },
    },
  })

  if (!expense) return errors.notFound('Expense not found')

  // M0: expenses of the person's places only
  if (!allowsCampus(await loadPlaces(session.user), expense.campusId)) {
    return errors.forbidden('Expense belongs to a different campus')
  }

  return successResponse(expense)
}

/** What was approved, kept beside an edit that waits. */
const approvedValues = (e: Record<string, unknown>) => Object.fromEntries(EXPENSE_CHECKED.map((k) => [k, k === 'amount' ? Number(e[k]) : e[k] instanceof Date ? (e[k] as Date).toISOString().slice(0, 10) : e[k] ?? null]))

async function PATCH_(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role, 'expenses', 'update')) {
    return errors.forbidden()
  }

  const { id } = await params

  const existing = await prisma.expense.findUnique({
    where: { id, isDeleted: false },
    select: { id: true, title: true, description: true, amount: true, category: true, categoryId: true, date: true, campusId: true, receiptUrl: true, notes: true, paymentSource: true, paymentReference: true, isApproved: true, beforeEdit: true, recordedByUserId: true },
  })

  if (!existing) return errors.notFound('Expense not found')
  if (!allowsCampus(await loadPlaces(session.user), existing.campusId)) {
    return errors.forbidden('Expense belongs to a different campus')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON body' }] } as never)
  }

  const parsed = updateExpenseSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  const cat = parsed.data.categoryId || parsed.data.category ? await resolveExpenseCategory(parsed.data.categoryId, parsed.data.category) : null // before the save, not on a second connection inside it
  const wanted = {
    ...(parsed.data.title && { title: parsed.data.title }),
    ...(parsed.data.description !== undefined && { description: parsed.data.description }),
    ...(parsed.data.amount && { amount: parsed.data.amount }),
    ...(cat && { category: cat.category, categoryId: cat.categoryId }),
    ...(parsed.data.date && { date: new Date(parsed.data.date) }),
    ...(parsed.data.receiptUrl !== undefined && { receiptUrl: parsed.data.receiptUrl }),
    ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
    ...(parsed.data.paymentSource !== undefined && { paymentSource: parsed.data.paymentSource }),
    ...(parsed.data.paymentReference !== undefined && { paymentReference: parsed.data.paymentReference }),
  }
  const changed = expenseChanges(existing, wanted)
  // owner 7/12: a changed amount is checked again — from the set amount it waits for a second person.
  // S2614 (owner 25/12): any edit of an approved expense waits too (not its receipt or notes); the approved values are kept beside it
  const ts = await getTreasurySettings(), role = session.user.role
  const over = changed.includes('amount') ? expenseWaitKind(Number(parsed.data.amount), role, ts, await weekTotalOf(existing.recordedByUserId ?? session.user.id, id)) : null
  const editWaits = existing.isApproved && ts.expenseApprovalOn && role !== 'SUPER_ADMIN' && changed.some((k) => (EXPENSE_CHECKED as readonly string[]).includes(k))
  const waitKind = over ?? (editWaits ? 'EDIT' : null)
  const waits = waitKind !== null
  const before = waits && (existing.isApproved || existing.beforeEdit) ? { ...(existing.isApproved ? approvedValues(existing) : (existing.beforeEdit as object)), byId: session.user.id } : null

  const updated = await prisma.$transaction(async (tx) => {
    const updatePayload: Prisma.ExpenseUncheckedUpdateInput = {
      ...wanted,
      ...(waits ? { isApproved: false, approvedBy: null, waitKind, ...(before && { beforeEdit: before as Prisma.InputJsonValue }), ...(parsed.data.overReason ? { overReason: parsed.data.overReason.trim().slice(0, 300) } : {}) } : {}),
    }

    let e
    try {
      e = await tx.expense.update({ where: { id }, data: updatePayload })
    } catch (err) {
      if (isExpensePaymentColumnMissingError(err)) {
        const safePayload = { ...updatePayload }
        delete safePayload.paymentSource
        delete safePayload.paymentReference
        e = await tx.expense.update({ where: { id }, data: safePayload })
      } else {
        throw err
      }
    }

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'Expense',
        entityId: id,
        changes: Object.fromEntries(changed.map((k) => [k, (wanted as Record<string, unknown>)[k]])) as Prisma.InputJsonValue,
      },
    })

    return e
  })

  // the cash box follows the edit where nothing was counted / closed after it; the rest waits for a decision (S2617)
  if (!waits) await movePaidFrom().catch((e) => console.error('[EXPENSE_BOX]', e))
  if (waits) await announcePendingExpense(updated, session.user.id)
  return successResponse(updated, waits ? 'Saved — waiting for approval · اتحفظ ومستني الموافقة' : 'Expense updated successfully')
}

async function DELETE_(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role, 'expenses', 'delete')) {
    return errors.forbidden()
  }

  const { id } = await params

  const existing = await prisma.expense.findUnique({
    where: { id, isDeleted: false },
    select: { id: true, campusId: true, isDeleted: true },
  })

  if (!existing) return errors.notFound('Expense not found')
  if (!allowsCampus(await loadPlaces(session.user), existing.campusId)) {
    return errors.forbidden('Expense belongs to a different campus')
  }

  // Soft delete inside transaction
  await prisma.$transaction(async (tx) => {
    await tx.expense.update({
      where: { id },
      data: { isDeleted: true },
    })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'DELETE', // Audited as DELETE, implemented as soft-delete
        entityType: 'Expense',
        entityId: id,
        changes: { isDeleted: true },
      },
    })
  })

  return successResponse(null, 'Expense deleted successfully')
}

// a03: a write into a closed month answers 409 with the reason
export const PATCH = withMonthLock(PATCH_)
export const DELETE = withMonthLock(DELETE_)
