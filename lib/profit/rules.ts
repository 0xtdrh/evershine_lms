/**
 * Step 4 (owner 4/12, docs/design-step4.md) — profitability, pure maths.
 * Costs in 3 layers:
 *  (a) DIRECT — expenses tied to the unit (a group / project) go on it as they are;
 *  (b) BRANCH — a branch's expenses (rent, power, cleaning) are shared over its units by room HOURS (setting: or INCOME / STUDENTS);
 *  (c) COMPANY — company expenses (admin, ads, system) are shared over every unit by INCOME (setting: or HOURS / STUDENTS).
 * Every line keeps HOW it was worked out («6 h of 40 h in the branch = 15% of 8,000 rent = 1,200») — owner: each row opens
 * and shows its costs in detail, by item name.
 * Units are groups (or one-to-one / recorded / extra fees …); `rollup` adds them up by course, branch, instructor, etc.
 */

export const BASES = ['HOURS', 'INCOME', 'STUDENTS'] as const
export type Basis = (typeof BASES)[number]
export interface Methods { branch: Basis; company: Basis }
export const DEFAULT_METHODS: Methods = { branch: 'HOURS', company: 'INCOME' }

export interface CostItem { label: string; amount: number }
export interface Unit {
  key: string
  branchId: string | null
  income: number
  teacherPay: number
  partnerShare: number
  direct: CostItem[]
  hours: number
  students: number
  sessions: number
  /** price of one student for the period (for the break-even) */
  pricePerStudent?: number | null
  /** free labels to roll up by: course, level, track, instructor, partner, mode, month … */
  dims?: Record<string, string | null>
}
export type LineKind = 'TEACHER' | 'PARTNER' | 'DIRECT' | 'BRANCH' | 'COMPANY'
export interface Line { kind: LineKind; label: string; amount: number; how?: { basis: Basis; mine: number; of: number; pct: number; pool: number } }
export interface Result {
  key: string
  income: number
  lines: Line[]
  costs: number
  profit: number
  /** profit ÷ income, % (null when no income) */
  margin: number | null
  perStudent: number | null
  perSession: number | null
  /** students needed so income covers the costs (null when no price) */
  breakEven: number | null
  flag: 'LOSS' | 'LOW' | 'OK'
}

const r2 = (n: number) => Math.round(n * 100) / 100
const weight = (u: Unit, b: Basis) => Math.max(0, b === 'HOURS' ? u.hours : b === 'INCOME' ? u.income : u.students)

/** Share pools over units by a basis; returns the lines for each unit (one per pool item, so names stay visible). */
function share(units: Unit[], items: CostItem[], basis: Basis, kind: 'BRANCH' | 'COMPANY'): Map<string, Line[]> {
  const out = new Map<string, Line[]>()
  const total = units.reduce((a, u) => a + weight(u, basis), 0)
  for (const u of units) {
    const mine = weight(u, basis)
    const pct = total > 0 ? mine / total : units.length ? 1 / units.length : 0
    out.set(u.key, items.filter((i) => i.amount).map((i) => ({ kind, label: i.label, amount: r2(i.amount * pct), how: { basis, mine: r2(total > 0 ? mine : 1), of: r2(total > 0 ? total : units.length), pct: r2(pct * 100), pool: r2(i.amount) } })))
  }
  return out
}

export function profitability(input: { units: Unit[]; branchCosts: Record<string, CostItem[]>; companyCosts: CostItem[]; methods?: Methods; lowMarginPct?: number }): Result[] {
  const m = input.methods ?? DEFAULT_METHODS
  const low = input.lowMarginPct ?? 15
  const branchLines = new Map<string, Line[]>()
  const byBranch = new Map<string, Unit[]>()
  for (const u of input.units) if (u.branchId) byBranch.set(u.branchId, [...(byBranch.get(u.branchId) ?? []), u])
  for (const [b, us] of byBranch) for (const [k, ls] of share(us, input.branchCosts[b] ?? [], m.branch, 'BRANCH')) branchLines.set(k, ls)
  const companyLines = share(input.units, input.companyCosts, m.company, 'COMPANY')
  return input.units.map((u) => {
    const lines: Line[] = [
      ...(u.teacherPay ? [{ kind: 'TEACHER' as const, label: 'Instructor pay', amount: r2(u.teacherPay) }] : []),
      ...(u.partnerShare ? [{ kind: 'PARTNER' as const, label: 'Partner share', amount: r2(u.partnerShare) }] : []),
      ...u.direct.filter((d) => d.amount).map((d) => ({ kind: 'DIRECT' as const, label: d.label, amount: r2(d.amount) })),
      ...(branchLines.get(u.key) ?? []),
      ...(companyLines.get(u.key) ?? []),
    ]
    return finish(u.key, u.income, lines, u.students, u.sessions, u.pricePerStudent ?? null, low)
  })
}

function finish(key: string, income: number, lines: Line[], students: number, sessions: number, price: number | null, low: number): Result {
  const costs = r2(lines.reduce((a, l) => a + l.amount, 0))
  const profit = r2(income - costs)
  const margin = income > 0 ? r2((profit / income) * 100) : null
  return {
    key, income: r2(income), lines, costs, profit, margin,
    perStudent: students > 0 ? r2(profit / students) : null,
    perSession: sessions > 0 ? r2(profit / sessions) : null,
    breakEven: price && price > 0 ? Math.ceil(costs / price) : null,
    flag: profit < 0 ? 'LOSS' : margin !== null && margin < low ? 'LOW' : 'OK',
  }
}

/** Add the units up by one dimension (course, branch, instructor …); lines with the same kind + label are merged. */
export function rollup(units: Unit[], results: Result[], dim: string, lowMarginPct = 15): (Result & { count: number })[] {
  const res = new Map(results.map((r) => [r.key, r]))
  const groups = new Map<string, { units: Unit[] }>()
  for (const u of units) {
    const k = (dim === 'branch' ? u.branchId : u.dims?.[dim]) ?? '—'
    groups.set(k, { units: [...(groups.get(k)?.units ?? []), u] })
  }
  return [...groups.entries()].map(([k, g]) => {
    const merged = new Map<string, Line>()
    for (const u of g.units) for (const l of res.get(u.key)?.lines ?? []) {
      const id = `${l.kind}|${l.label}`
      const had = merged.get(id)
      merged.set(id, had ? { ...had, amount: r2(had.amount + l.amount), how: undefined } : { ...l, how: undefined })
    }
    const income = g.units.reduce((a, u) => a + u.income, 0)
    const out = finish(k, income, [...merged.values()], g.units.reduce((a, u) => a + u.students, 0), g.units.reduce((a, u) => a + u.sessions, 0), null, lowMarginPct)
    return { ...out, count: g.units.length }
  }).sort((a, b) => a.profit - b.profit)
}

/** «What if»: the price or the number of students changes (everything else the same). */
export function whatIf(u: Unit, r: Result, change: { students?: number; price?: number }): { income: number; profit: number; margin: number | null } {
  const students = change.students ?? u.students
  const price = change.price ?? u.pricePerStudent ?? (u.students > 0 ? u.income / u.students : 0)
  const income = r2(students * price)
  const profit = r2(income - r.costs)
  return { income, profit, margin: income > 0 ? r2((profit / income) * 100) : null }
}

/** The sentence under a shared line: «6 h of 40 h = 15% of 8,000». */
export function howText(l: Line, lang: 'en' | 'ar'): string {
  if (!l.how) return ''
  const unit = { HOURS: ['h', 'ساعة'], INCOME: ['EGP income', 'ج.م دخل'], STUDENTS: ['students', 'طالب'] }[l.how.basis][lang === 'ar' ? 1 : 0]
  return lang === 'ar'
    ? `${l.how.mine} ${unit} من ${l.how.of} = ${l.how.pct}% من ${l.how.pool.toLocaleString('en-US')} = ${l.amount.toLocaleString('en-US')}`
    : `${l.how.mine} ${unit} of ${l.how.of} = ${l.how.pct}% of ${l.how.pool.toLocaleString('en-US')} = ${l.amount.toLocaleString('en-US')}`
}

/** Next month's guess from finished months: the last 3 months' average + half of the recent direction (never below 0 for income-like series when all are ≥ 0). */
export function forecastNext(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x))
  if (!v.length) return null
  const last3 = v.slice(-3)
  const avg = last3.reduce((a, x) => a + x, 0) / last3.length
  const slope = v.length >= 2 ? (v[v.length - 1] - v[Math.max(0, v.length - 4)]) / Math.min(3, v.length - 1) : 0
  const out = avg + slope / 2
  return r2(v.every((x) => x >= 0) ? Math.max(0, out) : out)
}
