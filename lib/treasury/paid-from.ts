/**
 * Night 25/12: «paid from» changed on an expense / a salary after its money movement was made. The movement goes to the
 * right box by itself only when nothing already counted or closed changes; everything else is listed in Data health and
 * a person decides. Used by sync.ts (moves) and lib/health/checks.ts (lists). Server-only; the decision is pure.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { ALL_SCOPE, ymOf } from '@/lib/month-close/rules'
import { pickAccount, type Route } from './rules'

export type PaidFromVerdict = 'MOVE' | 'RELABEL' | 'BANK' | 'CLOSED' | 'COUNTED'
export const PAID_FROM_WHY: Record<Exclude<PaidFromVerdict, 'MOVE' | 'RELABEL'>, [string, string]> = {
  BANK: ['matched with the bank', 'متطابقة مع البنك'], CLOSED: ['closed month', 'شهر مقفول'], COUNTED: ['a box was counted after it', 'الخزنة اتعدّت بعدها'],
}

export interface PaidFromMovement { date: Date; createdAt: Date; campusId: string | null; reconciled: boolean; fromAccountId: string | null; toAccountId: string | null }
export interface BoxCount { accountId: string; date: Date; createdAt: Date }

/** `locks`: "ym|scope" of the closed months. `campusOf`: the branch of each box. `counts`: every count that was not refused. */
export function paidFromVerdict(m: PaidFromMovement, counts: BoxCount[], locks: Set<string>, campusOf: Map<string, string | null>): PaidFromVerdict {
  const boxes = [m.fromAccountId, m.toAccountId].filter((x): x is string => !!x)
  const ym = ymOf(m.date)
  const closed = [ALL_SCOPE, m.campusId, ...boxes.map((b) => campusOf.get(b) ?? null)].some((s) => !!s && locks.has(`${ym}|${s}`))
  // the same box either way (two methods on one bank account): only the word changes
  if (m.fromAccountId && m.fromAccountId === m.toAccountId) return m.reconciled ? 'BANK' : closed ? 'CLOSED' : 'RELABEL'
  if (m.reconciled) return 'BANK'
  if (closed) return 'CLOSED'
  // after the count = a later day AND entered after it (a count takes in everything entered so far, whatever its date)
  const day = cairoToday(m.date)
  const counted = counts.some((c) => boxes.includes(c.accountId) && (day <= c.date.toISOString().slice(0, 10) || m.createdAt <= c.createdAt))
  return counted ? 'COUNTED' : 'MOVE'
}

export interface PaidFromRow extends PaidFromMovement {
  id: string; kind: 'EXPENSE' | 'SALARY'; sourceId: string; amount: number; oldMethod: string | null; newMethod: string; name: string; verdict: PaidFromVerdict
}

type Raw = { id: string; sourceId: string; kind: 'EXPENSE' | 'SALARY'; amount: unknown; date: Date; createdAt: Date; campusId: string | null; accountId: string | null; reconciledAt: Date | null; method: string | null; newMethod: string; name: string | null }

const source = (kind: string, table: string, link: string, name: string, live: string) => `SELECT m.id, s.id AS sourceId, '${kind}' AS kind, m.amount, m.date, m.createdAt, m.campusId, m.accountId, m.reconciledAt, m.method, COALESCE(NULLIF(s.paymentSource, ''), 'Cash') AS newMethod, ${name} AS name
  FROM MoneyMovement m JOIN ${table} s ON s.id = m.${link} WHERE ${live} AND NOT (m.method <=> COALESCE(NULLIF(s.paymentSource, ''), 'Cash'))`

/** Every expense / salary whose «paid from» is not the one its movement was made with, with what may happen to it. Reads only. */
export async function paidFromDiffs(): Promise<PaidFromRow[]> {
  const raw = [
    ...await prisma.$queryRawUnsafe<Raw[]>(source('EXPENSE', 'Expense', 'expenseId', 's.title', 's.isDeleted = 0 AND s.isApproved = 1')),
    ...await prisma.$queryRawUnsafe<Raw[]>(source('SALARY', 'SalarySlip', 'salarySlipId', "CONCAT(s.employeeName, ' · ', s.month)", "s.status = 'PAID' AND s.approvalStatus IN ('APPROVED','LEGACY')")),
  ]
  if (!raw.length) return []
  const [routes, counts, locks, accounts] = await Promise.all([
    prisma.accountRoute.findMany({ select: { method: true, campusId: true, accountId: true } }) as Promise<Route[]>,
    prisma.cashCount.findMany({ where: { status: { not: 'REJECTED' } }, select: { accountId: true, date: true, createdAt: true } }),
    prisma.monthLock.findMany({ where: { status: 'LOCKED' }, select: { ym: true, scopeKey: true } }),
    prisma.moneyAccount.findMany({ select: { id: true, campusId: true } }),
  ])
  const locked = new Set(locks.map((l) => `${l.ym}|${l.scopeKey}`)), campusOf = new Map(accounts.map((a) => [a.id, a.campusId]))
  return raw.map((r) => {
    const m = { date: new Date(r.date), createdAt: new Date(r.createdAt), campusId: r.campusId, reconciled: !!r.reconciledAt, fromAccountId: r.accountId, toAccountId: pickAccount(routes, r.newMethod, r.campusId) }
    return { ...m, id: r.id, kind: r.kind, sourceId: r.sourceId, amount: Number(r.amount), oldMethod: r.method, newMethod: r.newMethod, name: r.name ?? '', verdict: paidFromVerdict(m, counts, locked, campusOf) }
  })
}

/** Moves what is safe to move. Each row is claimed as it was read (matched with the bank meanwhile = left alone). */
export async function movePaidFrom(): Promise<number> {
  let n = 0
  for (const r of await paidFromDiffs()) {
    if (r.verdict !== 'MOVE' && r.verdict !== 'RELABEL') continue
    n += (await prisma.moneyMovement.updateMany({ where: { id: r.id, reconciledAt: null, accountId: r.fromAccountId, method: r.oldMethod }, data: { method: r.newMethod, accountId: r.toAccountId } })).count
  }
  return n
}

/** What a person has to decide (the same box either way changes nothing, so it is not asked). */
export const paidFromToDecide = async () => (await paidFromDiffs()).filter((r) => r.verdict !== 'MOVE' && r.verdict !== 'RELABEL' && !(r.fromAccountId && r.fromAccountId === r.toAccountId))
