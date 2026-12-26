/**
 * Night 25/12 (S2616, S2617): an expense / a salary changed after its money movement was made — «paid from», the amount, the
 * day, the branch, or it was deleted. The movement follows by itself only when nothing already counted, closed or matched
 * changes; everything else stays as it is and a person decides (paid-from-decide.ts, Accounts & Cash page). Used by sync.ts
 * (moves) and lib/health/checks.ts (lists). Server-only; the verdict is pure.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { ALL_SCOPE, ymOf } from '@/lib/month-close/rules'
import { pickAccount, type Route } from './rules'

export type PaidFromVerdict = 'MOVE' | 'RELABEL' | 'BANK' | 'CLOSED' | 'COUNTED'
export const PAID_FROM_WHY: Record<Exclude<PaidFromVerdict, 'MOVE' | 'RELABEL'>, [string, string]> = {
  BANK: ['matched with the bank', 'متطابقة مع البنك'], CLOSED: ['closed month', 'شهر مقفول'], COUNTED: ['a box was counted after it', 'الخزنة اتعدّت بعدها'],
}

export interface PaidFromMovement {
  date: Date; createdAt: Date; campusId: string | null; reconciled: boolean; fromAccountId: string | null; toAccountId: string | null
  /** S2617: the day and branch the source says now (missing = unchanged) */
  newDate?: Date; newCampusId?: string | null
  /** more than the word «paid from» changed */
  more?: boolean
  /** somebody already decided on it once: history, it never moves by itself again */
  settled?: boolean
}
export interface BoxCount { accountId: string; date: Date; createdAt: Date }

/** `locks`: "ym|scope" of the closed months. `campusOf`: the branch of each box. `counts`: every count that was not refused. */
export function paidFromVerdict(m: PaidFromMovement, counts: BoxCount[], locks: Set<string>, campusOf: Map<string, string | null>): PaidFromVerdict {
  const boxes = [m.fromAccountId, m.toAccountId].filter((x): x is string => !!x)
  const dates = [m.date, m.newDate ?? m.date]
  const scopes = [ALL_SCOPE, m.campusId, m.newCampusId, ...boxes.map((b) => campusOf.get(b) ?? null)]
  const closed = dates.some((d) => scopes.some((s) => !!s && locks.has(`${ymOf(d)}|${s}`)))
  // the same box either way (two methods on one bank account): only the word changes
  if (!m.more && m.fromAccountId && m.fromAccountId === m.toAccountId) return m.reconciled ? 'BANK' : closed ? 'CLOSED' : 'RELABEL'
  if (m.reconciled) return 'BANK'
  if (closed) return 'CLOSED'
  if (m.settled) return 'COUNTED'
  // after the count = a later day AND entered after it (a count takes in everything entered so far, whatever its date)
  const day = dates.map((d) => cairoToday(d)).sort()[0]
  const counted = counts.some((c) => boxes.includes(c.accountId) && (day <= c.date.toISOString().slice(0, 10) || m.createdAt <= c.createdAt))
  return counted ? 'COUNTED' : 'MOVE'
}

/** What the source (expense / salary) says. */
export interface SourceSays { method: string; amount: number; date: Date; campusId: string | null; deleted: boolean }
/** MoneyMovement.settled: the decision, what the source said then, and what is really booked in the boxes since. */
export interface Settled { how: 'KEEP' | 'FIX'; says: { method: string; amount: number; date: string; campusId: string | null; deleted: boolean }; box: { accountId: string | null; amount: number }; byId: string; at: string }

export interface PaidFromRow extends PaidFromMovement {
  id: string; kind: 'EXPENSE' | 'SALARY'; sourceId: string; name: string; verdict: PaidFromVerdict
  /** what is booked in the box now / what the source says now */
  amount: number; newAmount: number; oldMethod: string | null; newMethod: string; deleted: boolean
  /** the source values the box stands for (last decision, else the movement) — «put it back» */
  was: SourceSays
}

type Raw = {
  id: string; sourceId: string; kind: 'EXPENSE' | 'SALARY'; amount: unknown; date: Date; createdAt: Date; campusId: string | null; accountId: string | null; reconciledAt: Date | null; method: string | null
  settled: unknown; newMethod: string; newAmount: unknown; newDate: Date; newCampusId: string | null; deleted: unknown; name: string | null
}
const PAID = "COALESCE(NULLIF(s.paymentSource, ''), 'Cash')"
const MOVED = 'm.id, s.id AS sourceId, m.amount, m.date, m.createdAt, m.campusId, m.accountId, m.reconciledAt, m.method, m.settled'
// an edit that waits for approval (beforeEdit) changes nothing in the box yet
const EXPENSES = `SELECT ${MOVED}, 'EXPENSE' AS kind, ${PAID} AS newMethod, s.amount AS newAmount, s.date AS newDate, s.campusId AS newCampusId, s.isDeleted AS deleted, s.title AS name
  FROM MoneyMovement m JOIN Expense s ON s.id = m.expenseId
  WHERE (s.isDeleted = 1 OR (s.isApproved = 1 AND s.beforeEdit IS NULL AND (NOT (m.method <=> ${PAID}) OR ABS(m.amount - s.amount) >= 0.01 OR m.date <> s.date OR NOT (m.campusId <=> s.campusId) OR m.settled IS NOT NULL)))`
const SALARIES = `SELECT ${MOVED}, 'SALARY' AS kind, ${PAID} AS newMethod, m.amount AS newAmount, m.date AS newDate, m.campusId AS newCampusId, 0 AS deleted, CONCAT(s.employeeName, ' · ', s.month) AS name
  FROM MoneyMovement m JOIN SalarySlip s ON s.id = m.salarySlipId
  WHERE s.status = 'PAID' AND s.approvalStatus IN ('APPROVED','LEGACY') AND (NOT (m.method <=> ${PAID}) OR m.settled IS NOT NULL)`

const settledOf = (v: unknown): Settled | null => (!v ? null : typeof v === 'string' ? (JSON.parse(v) as Settled) : (v as Settled))
const ymd = (d: Date) => new Date(d).toISOString().slice(0, 10)
const same = (a: SourceSays, b: SourceSays) => (a.deleted && b.deleted) || (a.deleted === b.deleted && a.method === b.method && Math.abs(a.amount - b.amount) < 0.01 && ymd(a.date) === ymd(b.date) && a.campusId === b.campusId)

/** Every expense / salary that no longer says what its movement was made with, with what may happen to it. Reads only. */
export async function paidFromDiffs(): Promise<PaidFromRow[]> {
  const raw = [...await prisma.$queryRawUnsafe<Raw[]>(EXPENSES), ...await prisma.$queryRawUnsafe<Raw[]>(SALARIES)]
  if (!raw.length) return []
  const [routes, counts, locks, accounts] = await Promise.all([
    prisma.accountRoute.findMany({ select: { method: true, campusId: true, accountId: true } }) as Promise<Route[]>,
    prisma.cashCount.findMany({ where: { status: { not: 'REJECTED' } }, select: { accountId: true, date: true, createdAt: true } }),
    prisma.monthLock.findMany({ where: { status: 'LOCKED' }, select: { ym: true, scopeKey: true } }),
    prisma.moneyAccount.findMany({ select: { id: true, campusId: true } }),
  ])
  const locked = new Set(locks.map((l) => `${l.ym}|${l.scopeKey}`)), campusOf = new Map(accounts.map((a) => [a.id, a.campusId]))
  return raw.flatMap((r) => {
    const s = settledOf(r.settled)
    const says: SourceSays = { method: r.newMethod, amount: Number(r.newAmount), date: new Date(r.newDate), campusId: r.newCampusId, deleted: !!Number(r.deleted) }
    const was: SourceSays = s ? { ...s.says, date: new Date(`${s.says.date}T00:00:00Z`) } : { method: r.method ?? 'Cash', amount: Number(r.amount), date: new Date(r.date), campusId: r.campusId, deleted: false }
    if (same(says, was)) return []
    const from = s ? s.box.accountId : r.accountId
    // the routes may have changed since: only a changed method / branch looks for another box
    const to = says.deleted || (says.method === was.method && says.campusId === was.campusId) ? from : pickAccount(routes, says.method, says.campusId)
    const m: PaidFromMovement = {
      date: was.date, createdAt: new Date(r.createdAt), campusId: was.campusId, reconciled: !!r.reconciledAt, fromAccountId: from, toAccountId: to, newDate: says.date, newCampusId: says.campusId, settled: !!s,
      more: says.deleted || Math.abs(says.amount - was.amount) >= 0.01 || ymd(says.date) !== ymd(was.date) || says.campusId !== was.campusId,
    }
    return [{ ...m, id: r.id, kind: r.kind, sourceId: r.sourceId, name: r.name ?? '', amount: s ? s.box.amount : was.amount, newAmount: says.deleted ? 0 : says.amount, oldMethod: was.method, newMethod: says.method, deleted: says.deleted, was, verdict: paidFromVerdict(m, counts, locked, campusOf) }]
  })
}

/** Moves what is safe to move. Each row is claimed as it was read (matched with the bank meanwhile = left alone). */
export async function movePaidFrom(): Promise<number> {
  let n = 0
  for (const r of await paidFromDiffs()) {
    if ((r.verdict !== 'MOVE' && r.verdict !== 'RELABEL') || r.settled) continue
    const where = { id: r.id, reconciledAt: null, accountId: r.fromAccountId }
    n += r.deleted
      ? (await prisma.moneyMovement.deleteMany({ where })).count
      : (await prisma.moneyMovement.updateMany({ where, data: { method: r.newMethod, accountId: r.toAccountId, amount: r.newAmount, date: r.newDate, campusId: r.newCampusId } })).count
  }
  return n
}

/** What a person has to decide (the same box, amount, day and branch either way changes nothing, so it is not asked). */
export const paidFromToDecide = async () => (await paidFromDiffs()).filter((r) => r.verdict !== 'MOVE' && r.verdict !== 'RELABEL' && (r.more || !(r.fromAccountId && r.fromAccountId === r.toAccountId)))
