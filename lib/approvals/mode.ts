/** S2799: who says yes to money — the owner, or the branch manager up to numbers the owner writes. Pure (tests/approval-mode.test.ts). */
import { z } from 'zod'
import { LIMIT_KINDS, type LimitKind, type LimitTable } from './rules'

export const MODES = ['OWNER', 'BRANCH'] as const
export type Mode = (typeof MODES)[number]
export type Amounts = Record<LimitKind, number>
/** Who runs a branch: these two roles get the numbers; a job title with its own number still wins over them. */
export const RUNNERS = ['BRANCH_MANAGER', 'ADMIN'] as const
export const FIRST_AMOUNTS: Amounts = { DISCOUNT: 10, REFUND: 500, EXPENSE: 3000, VOID: 500, TRANSFER: 10000, BOX: 100, PAYROLL: 0 }

const egp = z.number().min(0).max(1_000_000)
export const modeSchema = z.object({
  mode: z.enum(MODES),
  amounts: z.object({ DISCOUNT: z.number().min(0).max(100), REFUND: egp, EXPENSE: egp, VOID: egp, TRANSFER: egp, BOX: egp, PAYROLL: z.number().min(0).max(10_000_000) }).strict(),
  /** the branch manager may see and approve expenses */
  expenses: z.boolean(),
  /** an expense waits from this amount · one person's total in 7 days (0 = off) */
  expenseFrom: egp, weeklyFrom: egp,
}).strict()
export type ModeInput = z.infer<typeof modeSchema>

/** The table after the choice. OWNER: nobody else has a number above zero, a job title's own numbers included. */
export function tableFor(table: LimitTable, mode: Mode, amounts: Amounts): LimitTable {
  const out: LimitTable = { ...table }, all = (f: (k: LimitKind) => number) => Object.fromEntries(LIMIT_KINDS.map((k) => [k, f(k)])) as Amounts
  for (const r of RUNNERS) out[r] = all((k) => (mode === 'OWNER' ? 0 : amounts[k]))
  if (mode === 'OWNER') for (const key of Object.keys(out)) if (!RUNNERS.includes(key as never)) out[key] = Object.fromEntries(Object.entries(out[key]).map(([k, v]) => [k, v === null ? null : 0]))
  return out
}
/** null = the numbers were written by hand in the table, or nothing was chosen yet. */
export function modeOf(table: LimitTable): Mode | null {
  const rows = RUNNERS.map((r) => table[r] ?? {})
  if (rows.some((r) => LIMIT_KINDS.some((k) => typeof r[k] !== 'number'))) return null
  if (Object.values(table).every((r) => Object.values(r).every((v) => !v))) return 'OWNER'
  return LIMIT_KINDS.every((k) => rows[0][k] === rows[1][k]) ? 'BRANCH' : null
}
export const amountsOf = (table: LimitTable): Amounts => (modeOf(table) === 'BRANCH' ? (table.BRANCH_MANAGER as Amounts) : FIRST_AMOUNTS)
