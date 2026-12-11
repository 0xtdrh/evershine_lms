/**
 * Reserve fund rules (owner 11/12, S840).
 *
 * 1. A month with a loss adds NOTHING (no minus): the owner's share, his draw and the reserve
 *    are 0; the loss stays visible on the statement (`splitProfit`).
 * 2. Never counted twice: for one period, the company-wide statement (campusId null) is the one
 *    that counts; the branch statements of that period count only when there is no company-wide
 *    one (an accountant of one branch makes branch statements).
 * 3. The balance and the running total are WORKED OUT from the rows (sum of what counts, in date
 *    order) — never read from a stored `cumulativeTotal` (regenerating an old month re-appends
 *    its row, so stored running totals of later rows go stale).
 */
import { prisma } from '@/lib/prisma'

/** The owner's share of a period and its split (75 % draw / 25 % reserve unless a reserve is asked). */
export function splitProfit(grossMargin: number, profitPercentage: number, requestedReserve?: number | null) {
  const allocation = grossMargin > 0 ? grossMargin * (profitPercentage / 100) : 0
  const reserve = allocation <= 0 ? 0 : requestedReserve ?? allocation * 0.25
  return { allocation, reserve, draw: allocation - reserve, remaining: grossMargin - allocation }
}

export type LedgerRow = { id: string; campusId: string | null; periodLabel: string | null; contributionAmount: unknown; transactionDate: Date }

/** Which rows count + the running total of each, oldest first. Pure. */
export function reserveRunning(rows: LedgerRow[], campusId?: string | null) {
  const companyPeriods = new Set(rows.filter((r) => r.campusId === null).map((r) => r.periodLabel ?? ''))
  const sorted = [...rows].sort((a, b) => a.transactionDate.getTime() - b.transactionDate.getTime())
  const out = new Map<string, { counted: boolean; amount: number; running: number }>()
  let running = 0
  for (const r of sorted) {
    const amount = Math.max(0, Number(r.contributionAmount ?? 0))
    // one place asked: its own rows (for following that branch); otherwise the company rule
    const counted = campusId ? r.campusId === campusId : r.campusId === null || !companyPeriods.has(r.periodLabel ?? '')
    if (counted) running += amount
    out.set(r.id, { counted, amount, running })
  }
  return { byId: out, balance: running }
}

async function allRows(): Promise<LedgerRow[]> {
  return prisma.reserveFundLedger.findMany({ select: { id: true, campusId: true, periodLabel: true, contributionAmount: true, transactionDate: true } })
}

/** The reserve balance (company rule), or the total of one branch's own rows when a campus is given. */
export async function reserveBalance(campusId?: string | null): Promise<number> {
  return reserveRunning(await allRows(), campusId).balance
}

/** Running totals for the ledger screen. */
export async function reserveLedgerView(campusId?: string | null) {
  return reserveRunning(await allRows(), campusId)
}
