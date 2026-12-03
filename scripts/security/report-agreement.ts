/**
 * Phase 3 «reports correctness» (owner 4/12): reports that show the SAME number must agree. Read-only; prints every month
 * where two reports disagree. Run on any database:
 *
 *   DATABASE_URL=mysql://root@127.0.0.1:3499/e2e npx tsx scripts/security/report-agreement.ts
 *
 * Today: income, refunds, expenses, salaries and profit of the company month by month —
 *   month report / month close / P&L headline  (lib/month-close/report.ts monthTotals → lib/finance/pnl-totals.ts)
 *   business growth / owner board              (lib/business/engine.ts businessGrowth monthRows)
 */
import { monthTotals } from '../../lib/month-close/report'
import { businessGrowth } from '../../lib/business/engine'
import { ALL_PLACES } from '../../lib/places/rules'
import { prisma } from '../../lib/prisma'

const close = (a: number | null | undefined, b: number | null | undefined) => Math.abs((a ?? 0) - (b ?? 0)) < 0.01

async function main() {
  const g = await businessGrowth({ id: 'report-check', role: 'SUPER_ADMIN' }, ALL_PLACES, { months: 12 })
  let bad = 0, checked = 0
  for (const r of g.monthRows as { ym: string; income: number; refunds: number; expenses: number; salaries: number; profit: number | null }[]) {
    const m = await monthTotals(r.ym, null)
    const pairs: [string, number | null, number | null][] = [
      ['income', m.income, r.income], ['refunds', m.refunds, r.refunds], ['expenses', m.expenses, r.expenses], ['salaries', m.salaries, r.salaries], ['profit', m.profit, r.profit],
    ]
    for (const [k, a, b] of pairs) {
      checked++
      if (!close(a, b)) { bad++; console.log(`BAD  ${r.ym} ${k}: month report ${a} ≠ business growth ${b}`) }
    }
  }
  console.log(`\n${checked} numbers compared, ${bad} disagree`)
  await prisma.$disconnect()
}

main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1) })
