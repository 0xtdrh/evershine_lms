/**
 * Phase 3 «reports correctness» (owner 4/12): reports that show the SAME number must agree. Read-only; prints every month
 * where two reports disagree. Run on any database:
 *
 *   DATABASE_URL=mysql://root@127.0.0.1:3499/e2e npx tsx scripts/security/report-agreement.ts
 *
 * Today: income, refunds, expenses, salaries and profit of the company month by month —
 *   month report / month close / P&L headline  (lib/month-close/report.ts monthTotals → lib/finance/pnl-totals.ts)
 *   business growth / owner board              (lib/business/engine.ts businessGrowth monthRows)
 * Added 5/12: active students, new students and the attendance % of each month — business growth / owner board
 *   against a plain count of the attendance records (present + late = attended, owner 24/10).
 */
import { monthTotals } from '../../lib/month-close/report'
import { businessGrowth } from '../../lib/business/engine'
import { pct } from '../../lib/business/calc'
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
  // 5/12: students — counted straight from the attendance records
  const att = await prisma.$queryRaw<{ ym: string; active: bigint; n: bigint; p: bigint }[]>`
    SELECT DATE_FORMAT(r.attendanceDate, '%Y-%m') AS ym, COUNT(DISTINCT e.studentId) AS active, COUNT(*) AS n, SUM(r.status IN ('PRESENT','LATE')) AS p
    FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId
    JOIN ClassSection c ON c.id = e.classSectionId JOIN Student s ON s.id = e.studentId
    GROUP BY ym`
  const firsts = await prisma.$queryRaw<{ ym: string; n: bigint }[]>`
    SELECT f.ym, COUNT(*) AS n FROM (SELECT e.studentId, DATE_FORMAT(MIN(r.attendanceDate), '%Y-%m') AS ym
      FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId
      JOIN ClassSection c ON c.id = e.classSectionId JOIN Student s ON s.id = e.studentId GROUP BY e.studentId) f GROUP BY f.ym`
  const byYm = new Map(att.map((x) => [x.ym, x]))
  const newBy = new Map(firsts.map((x) => [x.ym, Number(x.n)]))
  for (const r of g.monthRows as { ym: string; active: number; newStudents: number; attendancePct: number | null }[]) {
    const x = byYm.get(r.ym)
    // the same rounding as business growth (one decimal) — rounding twice turned 81.48 → 81.5 → 82 (6/12)
    const pctSql = x && Number(x.n) ? pct(Number(x.p), Number(x.n)) : null
    const pairs: [string, number | null, number | null][] = [
      ['active students', x ? Number(x.active) : 0, r.active], ['new students', newBy.get(r.ym) ?? 0, r.newStudents],
      ['attendance %', pctSql, r.attendancePct],
    ]
    for (const [k, a, b] of pairs) {
      checked++
      if (!close(a, b)) { bad++; console.log(`BAD  ${r.ym} ${k}: attendance records ${a} ≠ business growth ${b}`) }
    }
  }
  console.log(`\n${checked} numbers compared, ${bad} disagree`)
  await prisma.$disconnect()
}

main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1) })
