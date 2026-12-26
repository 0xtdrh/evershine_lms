/**
 * Owner 7/12: an expense of the set amount or more (Accounts & Cash → Settings) waits for a second person who has
 * expenses:approve. While it waits it is left out of the cash box, budget, P&L and profit (they all read isApproved).
 * Reject = the expense is removed (soft delete, reason kept in notes); a refused EDIT of an approved expense puts back what was
 * approved (S2614, `beforeEdit`). One decision at a time (updateMany claim).
 */

import { addToNote } from '@/lib/db/note'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { allowsCampus } from '@/lib/places/rules'
import { loadPlaces } from '@/lib/places/server'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { expenseDecisionRefusal, type ExpenseBefore } from '@/lib/treasury/rules'

type Who = { id: string; role: string; campusId?: string | null }
export class ExpenseDecisionError extends Error {
  constructor(message: string, public status = 409) { super(message) }
}

/** owner 8/12: the same person's expenses recorded in the last 7 days (not removed), without `exceptId` — for the weekly limit. */
export async function weekTotalOf(userId: string, exceptId?: string): Promise<number> {
  const agg = await prisma.expense.aggregate({
    where: { recordedByUserId: userId, isDeleted: false, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    _sum: { amount: true },
  })
  return Number(agg._sum.amount ?? 0)
}

/** Tell the approvers of the expense's place that one waits (never the person who recorded it). */
export async function announcePendingExpense(e: { id: string; title: string; amount: unknown; campusId: string }, recorderId: string) {
  try {
    const approvers = (await usersWithPermission('expenses', 'approve', e.campusId)).filter((x) => x !== recorderId)
    await notifyUsers(approvers, 'TREASURY_APPROVAL', {
      title: `Expense to approve: ${e.title}`, message: `${Number(e.amount)} EGP`,
      titleAr: `مصروف مستني موافقتك: ${e.title}`, messageAr: `${Number(e.amount)} ج.م`, relatedId: e.id,
    })
  } catch (err) {
    console.error('[EXPENSE_PENDING_NOTIFY]', err)
  }
}

/** The approved values, as an update. */
function putBack({ byId: _by, date, ...b }: ExpenseBefore): Prisma.ExpenseUncheckedUpdateManyInput {
  return { ...(b as Prisma.ExpenseUncheckedUpdateManyInput), ...(date && { date: new Date(`${date}T00:00:00Z`) }) }
}

export async function decideExpense(user: Who, id: string, approve: boolean, reason?: string | null) {
  const e = await prisma.expense.findUnique({ where: { id }, select: { id: true, title: true, amount: true, campusId: true, isApproved: true, isDeleted: true, recordedByUserId: true, notes: true, beforeEdit: true } })
  if (!e) throw new ExpenseDecisionError('Expense not found · المصروف مش موجود', 404)
  if (!allowsCampus(await loadPlaces(user as never), e.campusId)) throw new ExpenseDecisionError('Expense not found · المصروف مش موجود', 404)
  const before = e.beforeEdit as unknown as ExpenseBefore | null
  const refusal = expenseDecisionRefusal({ ...e, editedById: before?.byId }, user)
  if (refusal) throw new ExpenseDecisionError(refusal, refusal.startsWith('Another') ? 403 : 409)
  const why = (reason ?? '').trim().slice(0, 300)
  if (!approve && !why) throw new ExpenseDecisionError('Write why it is rejected · اكتب سبب الرفض', 400)

  // one decision at a time: only the request that still finds it waiting changes it
  const claimed = await prisma.expense.updateMany({
    where: { id, isApproved: false, isDeleted: false },
    data: approve
      ? { isApproved: true, approvedBy: user.id, beforeEdit: Prisma.DbNull }
      : before ? { ...putBack(before), isApproved: true, beforeEdit: Prisma.DbNull, waitKind: null, notes: addToNote(e.notes, `Edit refused · التعديل اترفض: ${why}`) }
      : { isDeleted: true, approvedBy: user.id, notes: addToNote(e.notes, `Rejected · اترفض: ${why}`) },
  })
  if (claimed.count !== 1) throw new ExpenseDecisionError('Someone already decided this expense · حد تاني قرر في المصروف ده خلاص')

  await prisma.auditLog.create({ data: { userId: user.id, action: approve ? 'APPROVE' : 'REJECT', entityType: 'Expense', entityId: id, changes: { amount: Number(e.amount), reason: why || null } } }).catch(() => null)
  await notifyUsers([...new Set([e.recordedByUserId, before?.byId])].map((x) => (x && x !== user.id ? x : null)), 'TREASURY_APPROVAL', approve
    ? { title: `Expense approved: ${e.title}`, message: `${Number(e.amount)} EGP`, titleAr: `المصروف اتوافق عليه: ${e.title}`, messageAr: `${Number(e.amount)} ج.م`, relatedId: id }
    : { title: `Expense rejected: ${e.title}`, message: why, titleAr: `المصروف اترفض: ${e.title}`, messageAr: why, relatedId: id })
  return { id, approved: approve, putBack: !approve && !!before }
}
