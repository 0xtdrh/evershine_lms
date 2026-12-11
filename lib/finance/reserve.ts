/**
 * Reserve fund balance = the SUM of every contribution in the ledger (of one place, or all).
 *
 * Do not read `cumulativeTotal` of the newest row as "the balance": it is a running total
 * kept per place, so the newest row of another place (or of the shown page / year filter)
 * gives a wrong figure, and regenerating an old month re-appends its row at the end, so the
 * stored running totals of later rows no longer add up.
 */
import { prisma } from '@/lib/prisma'

export async function reserveBalance(campusId?: string | null): Promise<number> {
  const agg = await prisma.reserveFundLedger.aggregate({
    where: campusId ? { campusId } : {},
    _sum: { contributionAmount: true },
  })
  return Number(agg._sum.contributionAmount ?? 0)
}
