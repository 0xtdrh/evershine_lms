/**
 * N3 pure rules (docs/design-N3.md): selling Nova Daily to families outside the courses — plans with a price set by the owner
 * (0 = not sold), a free trial once per child, a sibling discount, periods that follow on (S1805 / S1806 / S1830 / S1949).
 * A child in an ACTIVE group plays free (S1809) — that rule lives in mayPlay.
 */
import { z } from 'zod'

export const PLAN_KEYS = ['M1', 'M3', 'Y1'] as const
export type PlanKey = (typeof PLAN_KEYS)[number]
export const PLAN_MONTHS: Record<PlanKey, number> = { M1: 1, M3: 3, Y1: 12 }
export const PLAN_NAMES: Record<PlanKey, [string, string]> = { M1: ['One month', 'شهر'], M3: ['3 months', '3 شهور'], Y1: ['One year', 'سنة'] }

export const salesSchema = z.object({
  /** selling switched on (the public trial + buying); off = only children in a course play */
  on: z.boolean().default(false),
  trialDays: z.number().int().min(0).max(30).default(7),
  /** EGP per plan; 0 = this plan is not sold */
  prices: z.object({ M1: z.number().min(0).max(100000).default(0), M3: z.number().min(0).max(100000).default(0), Y1: z.number().min(0).max(100000).default(0) }).default({ M1: 0, M3: 0, Y1: 0 }),
  /** % off for the 2nd child onwards of the same family with a paid period running */
  siblingPct: z.number().int().min(0).max(90).default(0),
  /** S1813: tell the family N days before the trial ends («your child's report is ready») */
  trialNoticeDays: z.number().int().min(0).max(10).default(2),
})
export type SalesSettings = z.infer<typeof salesSchema>
export const cleanSales = (v: unknown): SalesSettings => { const p = salesSchema.safeParse(v ?? {}); return p.success ? p.data : salesSchema.parse({}) }

const addDays = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const addMonths = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`); const dd = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(dd, last)); return d.toISOString().slice(0, 10)
}
export { addDays }

/** the price a family pays for a plan (sibling discount when another child of the family already has a paid period running) */
export function priceFor(s: SalesSettings, plan: PlanKey, siblingPaid: boolean): number | null {
  const base = s.prices[plan]
  if (!base) return null
  return Math.round(base * (siblingPaid && s.siblingPct ? 1 - s.siblingPct / 100 : 1))
}

export type Sub = { kind: string; status: string; fromDay: string; toDay: string }
/** where the child stands today: ACTIVE (with the last day), WAITING (an invoice not paid), or NONE; trialUsed = never twice */
export function subState(subs: Sub[], today: string) {
  const live = subs.filter((x) => x.status === 'ACTIVE' && x.fromDay <= today && x.toDay >= today)
  const ends = subs.filter((x) => x.status === 'ACTIVE').map((x) => x.toDay).sort().at(-1) ?? null
  return {
    active: live.length > 0, until: live.length ? ends : null, kind: live.find((x) => x.kind === 'PAID') ? 'PAID' : live[0]?.kind ?? null,
    waiting: subs.some((x) => x.status === 'WAITING'), trialUsed: subs.some((x) => x.kind === 'TRIAL'), lastEnd: ends,
  }
}

/** a paid period starts the day after the last active one (never lost days), or today */
export function nextPeriod(lastEnd: string | null, today: string, plan: PlanKey) {
  const from = lastEnd && lastEnd >= today ? addDays(lastEnd, 1) : today
  return { fromDay: from, toDay: addDays(addMonths(from, PLAN_MONTHS[plan]), -1) }
}
export const trialPeriod = (today: string, days: number) => ({ fromDay: today, toDay: addDays(today, Math.max(1, days) - 1) })
