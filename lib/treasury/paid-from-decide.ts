/**
 * S2616 / S2617 (owner 25/12): an old expense changed after a box was counted, a month closed or the bank matched it. Nothing moves
 * by itself; a person chooses:
 *   KEEP   = the boxes are right as they are, only the words of the expense changed
 *   FIX    = the money really changed: the difference is booked TODAY (counts and closed months stay as they were)
 *   REVERT = the change was a mistake: the expense goes back to what the box says
 * Who: the branch manager for his own branch's cash box; company accounts, a closed month and salaries = Admin / Super Admin.
 * Never the person who changed it. Every decision is in the change log with a name. Server-only; `mayDecide` / `choices` are pure.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { loadPlaces, type Who } from '@/lib/places/server'
import { withNamedLock } from '@/lib/db/named-lock'
import { staffNames } from '@/lib/contacts/contact-log'
import { notifyUsers } from '@/lib/notifications/events'
import { paidFromToDecide, PAID_FROM_WHY, type PaidFromRow, type Settled } from './paid-from'
import { TreasuryError } from './errors'

export const DECISIONS = ['KEEP', 'FIX', 'REVERT'] as const
export type Decision = (typeof DECISIONS)[number]
type Row = Pick<PaidFromRow, 'verdict' | 'kind'>
export interface Box { campusId: string | null; kind: string }

/** The bank's own statement says what happened, so its amount is never corrected; an expense of a closed month cannot be edited back. */
export const choices = (r: Row): Decision[] => (r.verdict === 'BANK' ? ['KEEP', 'REVERT'] : r.verdict === 'CLOSED' ? ['KEEP', 'FIX'] : ['KEEP', 'FIX', 'REVERT'])

export function mayDecide(r: Row, boxes: Box[], me: { company: boolean; branch: boolean; all: boolean; campusIds: string[] }): boolean {
  const mine = boxes.length > 0 && boxes.every((b) => !!b.campusId && me.campusIds.includes(b.campusId))
  if (me.company) return me.all || mine
  return me.branch && r.kind === 'EXPENSE' && r.verdict === 'COUNTED' && mine && boxes.every((b) => b.kind === 'CASH')
}

const MONEY_FIELDS = ['paymentSource', 'amount', 'date', 'campusId', 'isDeleted']
/** Who changed the money part of each source last (from the change log). */
async function changers(rows: PaidFromRow[]): Promise<Map<string, string>> {
  const logs = rows.length ? await prisma.auditLog.findMany({
    where: { entityType: { in: ['Expense', 'SalarySlip'] }, entityId: { in: [...new Set(rows.map((r) => r.sourceId))] }, action: { in: ['UPDATE', 'DELETE'] } },
    orderBy: { timestamp: 'desc' }, select: { entityId: true, userId: true, changes: true }, take: 2000,
  }) : []
  const out = new Map<string, string>()
  for (const l of logs) {
    const c = (l.changes ?? {}) as Record<string, unknown>
    const fields = Object.keys((c.auto ? c.changed : c) ?? {})
    if (l.entityId && !out.has(l.entityId) && fields.some((f) => MONEY_FIELDS.includes(f))) out.set(l.entityId, l.userId)
  }
  return out
}

async function visible(user: Who) {
  const places = await loadPlaces(user)
  const can = (r: string, a: string) => checkPermission(user.role as never, r as never, a as never)
  const me = { company: can('expenses', 'approve'), branch: user.role === 'BRANCH_MANAGER' && can('treasury', 'approve'), all: places.all, campusIds: places.campusIds }
  const seesSalaries = can('salaries', 'read')
  const rows = (await paidFromToDecide()).filter((r) => (r.kind !== 'SALARY' || seesSalaries) && (places.all || [r.campusId, r.newCampusId].some((c) => !!c && places.campusIds.includes(c))))
  const accounts = new Map((rows.length ? await prisma.moneyAccount.findMany({ select: { id: true, name: true, campusId: true, kind: true } }) : []).map((a) => [a.id, a]))
  const by = await changers(rows)
  const boxesOf = (r: PaidFromRow) => [...new Set([r.fromAccountId, r.toAccountId])].flatMap((id) => (id ? accounts.get(id) ?? [] : []))
  return { rows: rows.map((r) => ({ r, changedBy: by.get(r.sourceId) ?? null, may: mayDecide(r, boxesOf(r), me), mine: by.get(r.sourceId) === user.id })), accounts }
}

/** The rows for the Accounts & Cash page. */
export async function boxDiffs(user: Who) {
  const { rows, accounts } = await visible(user)
  const names = await staffNames(rows.map((x) => x.changedBy).filter((x): x is string => !!x))
  const box = (id: string | null) => (id ? accounts.get(id)?.name ?? null : null)
  const day = (d: Date | undefined) => (d ? d.toISOString().slice(0, 10) : null)
  return rows.map(({ r, changedBy, may, mine }) => ({
    id: r.id, kind: r.kind, name: r.name, why: PAID_FROM_WHY[r.verdict as keyof typeof PAID_FROM_WHY], deleted: r.deleted,
    before: { amount: r.amount, box: box(r.fromAccountId), date: day(r.date) }, after: { amount: r.newAmount, box: box(r.toAccountId), date: day(r.newDate) },
    changedBy: changedBy ? names.get(changedBy) ?? null : null, mine, choices: may && !mine ? choices(r) : [],
  }))
}
export type BoxDiff = Awaited<ReturnType<typeof boxDiffs>>[number]
export const boxDiffsToDecide = async (user: Who) => (await visible(user)).rows.filter((x) => x.may && !x.mine).length

export async function decideBoxDiff(user: Who, id: string, how: Decision, note?: string | null) {
  return withNamedLock(`tn-boxdiff:${id}`, () => decide(user, id, how, note), () => { throw new TreasuryError('Someone is deciding on it right now · حد تاني بيقرر فيها دلوقتي') })
}

async function decide(user: Who, id: string, how: Decision, note?: string | null) {
  const { rows, accounts } = await visible(user)
  const x = rows.find((v) => v.r.id === id)
  if (!x) throw new TreasuryError('Already decided, or not in your branches · اتقرر فيها قبل كده، أو مش في فروعك')
  const { r } = x
  if (x.mine) throw new TreasuryError('You changed it, so another person decides · إنت اللي غيّرتها، فلازم حد تاني يقرر')
  if (!x.may) throw new TreasuryError('Company accounts, a closed month and salaries are decided by the management · حسابات الشركة والشهر المقفول والمرتبات الإدارة هي اللي بتقرر فيها')
  if (!choices(r).includes(how)) throw new TreasuryError(r.verdict === 'BANK' ? 'The bank matched this amount, it cannot be corrected here · البنك طابق المبلغ ده، ماينفعش يتصحّح من هنا' : 'The month is closed: the expense cannot be put back · الشهر مقفول: المصروف ماينفعش يرجع زي ما كان')

  const says = { method: r.newMethod, amount: r.deleted ? r.was.amount : r.newAmount, date: (r.newDate ?? r.date).toISOString().slice(0, 10), campusId: r.newCampusId ?? null, deleted: r.deleted }
  await prisma.$transaction(async (tx) => {
    if (how === 'REVERT') {
      if (r.kind === 'SALARY') await tx.salarySlip.update({ where: { id: r.sourceId }, data: { paymentSource: r.was.method } })
      else await tx.expense.update({ where: { id: r.sourceId }, data: { paymentSource: r.was.method, amount: r.was.amount, date: r.was.date, ...(r.was.campusId && { campusId: r.was.campusId }), isDeleted: false, isApproved: true, beforeEdit: Prisma.DbNull } })
    } else {
      const box = how === 'FIX' ? { accountId: r.toAccountId, amount: r.newAmount } : { accountId: r.fromAccountId, amount: r.amount }
      const settled: Settled = { how, says, box, byId: user.id, at: new Date().toISOString() }
      await tx.moneyMovement.update({ where: { id: r.id }, data: { settled: settled as unknown as Prisma.InputJsonValue } })
      if (how === 'FIX') {
        const line = (accountId: string | null, delta: number, campusId: string | null) => ({ accountId, direction: delta > 0 ? 'IN' : 'OUT', amount: Math.abs(Math.round(delta * 100) / 100), date: new Date(), kind: 'ADJUST', method: null, campusId, note: `Correction · تصحيح: ${r.name}`.slice(0, 300) })
        const lines = r.fromAccountId === r.toAccountId
          ? [line(r.fromAccountId, r.amount - r.newAmount, r.campusId)]
          : [line(r.fromAccountId, r.amount, r.campusId), line(r.toAccountId, -r.newAmount, r.newCampusId ?? r.campusId)]
        for (const data of lines) if (data.amount >= 0.01) await tx.moneyMovement.create({ data })
      }
    }
    await tx.auditLog.create({ data: { userId: user.id, action: 'DECIDE', entityType: r.kind === 'SALARY' ? 'SalarySlip' : 'Expense', entityId: r.sourceId, changes: { decision: how, note: note?.trim() || null, was: { ...r.was, date: r.was.date.toISOString().slice(0, 10), box: accounts.get(r.fromAccountId ?? '')?.name ?? null }, now: { ...says, box: accounts.get(r.toAccountId ?? '')?.name ?? null } } } })
  })
  const said = { KEEP: ['The box stays as it is', 'الخزنة فضلت زي ما هي'], FIX: ['The box was corrected today', 'الخزنة اتصحّحت بتاريخ النهاردة'], REVERT: ['It was put back as it was', 'رجع زي ما كان'] }[how]
  await notifyUsers([x.changedBy], 'TREASURY_APPROVAL', { title: `Your change was looked at: ${r.name}`, titleAr: `اتقرر في التعديل بتاعك: ${r.name}`, message: said[0], messageAr: said[1], relatedId: r.sourceId }).catch(() => 0)
  return { id, how }
}
