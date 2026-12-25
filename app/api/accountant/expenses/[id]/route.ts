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
import { expenseWaitKind } from '@/lib/treasury/rules'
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
    select: { id: true, campusId: true, isDeleted: true, recordedByUserId: true },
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

  // owner 7/12: a changed amount is checked again — from the set amount it waits for a second person (an approved
  // expense raised later can not slip through)
  const waitKind = parsed.data.amount ? expenseWaitKind(Number(parsed.data.amount), session.user.role, await getTreasurySettings(), await weekTotalOf(existing.recordedByUserId ?? session.user.id, id)) : null
  const waits = parsed.data.amount ? waitKind !== null : null

  const cat = parsed.data.categoryId || parsed.data.category ? await resolveExpenseCategory(parsed.data.categoryId, parsed.data.category) : null // before the save, not on a second connection inside it
  const updated = await prisma.$transaction(async (tx) => {
    const updatePayload: Prisma.ExpenseUncheckedUpdateInput = {
      ...(parsed.data.title && { title: parsed.data.title }),
      ...(parsed.data.description !== undefined && { description: parsed.data.description }),
      ...(parsed.data.amount && { amount: parsed.data.amount }),
      ...(cat && { category: cat.category, categoryId: cat.categoryId }),
      ...(parsed.data.date && { date: new Date(parsed.data.date) }),
      ...(parsed.data.receiptUrl !== undefined && { receiptUrl: parsed.data.receiptUrl }),
      ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
      ...(parsed.data.paymentSource !== undefined && { paymentSource: parsed.data.paymentSource }),
      ...(parsed.data.paymentReference !== undefined && { paymentReference: parsed.data.paymentReference }),
      ...(waits === true ? { isApproved: false, approvedBy: null, waitKind, ...(parsed.data.overReason ? { overReason: parsed.data.overReason.trim().slice(0, 300) } : {}) } : {}),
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

    // money check 28/11: the cash box follows the edited expense at once (amount / date / branch), unless the bank
    // statement was already matched to it (then the money rule in Data Health shows the difference)
    await tx.moneyMovement.updateMany({ where: { expenseId: id, reconciledAt: null }, data: { amount: e.amount, date: e.date, campusId: e.campusId } })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'Expense',
        entityId: id,
        changes: parsed.data,
      },
    })

    return e
  })

  if (waits === true) await announcePendingExpense(updated, session.user.id)
  return successResponse(updated, waits === true ? 'Saved — waiting for approval · اتحفظ ومستني الموافقة' : 'Expense updated successfully')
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
