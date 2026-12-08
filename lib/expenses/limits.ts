/**
 * Owner 8/12: follow-up of the expense limits + a suggestion for the best limits, from real expenses. Pure (tests).
 * - Each person's last 7 days against the weekly limit: OK / NEAR (≥ 80%) / OVER.
 * - Suggested limits = the amount 90% of expenses stay under (one expense), and 90% of one person's weeks stay under
 *   (weekly), rounded to a neat number. Fewer than 10 expenses → no suggestion yet.
 * - "Would wait": how many of these expenses would have waited with given limits (to compare now vs suggested).
 */

export interface ExpRow { amount: number; userId: string | null; createdAt: Date }
const DAY = 86_400_000

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))
  return s[i]
}

/** Round UP to a neat limit: 50s under 1,000, 100s under 10,000, 500s above. */
export function neatLimit(n: number): number {
  if (!(n > 0)) return 0
  const step = n < 1000 ? 50 : n < 10_000 ? 100 : 500
  return Math.ceil(n / step) * step
}

/** One person's 7-day buckets counted back from `now` (bucket 0 = the last 7 days). */
export function weeklyTotals(rows: ExpRow[], now: Date): number[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    if (!r.userId) continue
    const b = Math.floor((now.getTime() - r.createdAt.getTime()) / (7 * DAY))
    if (b < 0) continue
    const k = `${r.userId}|${b}`
    m.set(k, (m.get(k) ?? 0) + r.amount)
  }
  return [...m.values()]
}

export function suggestLimits(rows: ExpRow[], now: Date): { single: number; weekly: number } | null {
  if (rows.length < 10) return null
  return { single: neatLimit(percentile(rows.map((r) => r.amount), 90)), weekly: neatLimit(percentile(weeklyTotals(rows, now), 90)) }
}

/** How many expenses would have waited (in the order they were recorded, each person's rolling 7 days). */
export function wouldWait(rows: ExpRow[], single: number, weekly: number): number {
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  let n = 0
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i]
    if (single > 0 && r.amount >= single) { n++; continue }
    if (weekly > 0 && r.userId) {
      let before = 0
      for (let j = 0; j < i; j++) {
        const o = sorted[j]
        if (o.userId === r.userId && r.createdAt.getTime() - o.createdAt.getTime() < 7 * DAY) before += o.amount
      }
      if (before + r.amount >= weekly) n++
    }
  }
  return n
}

export type WeekState = 'OK' | 'NEAR' | 'OVER'
export function weekState(total: number, weekly: number): WeekState {
  if (!(weekly > 0)) return 'OK'
  return total >= weekly ? 'OVER' : total >= weekly * 0.8 ? 'NEAR' : 'OK'
}
