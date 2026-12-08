import { describe, expect, it } from 'vitest'
import { neatLimit, percentile, suggestLimits, weekState, wouldWait, type ExpRow } from '@/lib/expenses/limits'

const now = new Date('2026-12-08T12:00:00Z')
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000)

describe('owner 8/12 — expense limits follow-up and suggestion', () => {
  it('percentile and neat numbers', () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9)
    expect(neatLimit(612)).toBe(650)
    expect(neatLimit(2310)).toBe(2400)
    expect(neatLimit(12_100)).toBe(12_500)
  })
  it('no suggestion before 10 expenses; then the 90% amounts', () => {
    const rows: ExpRow[] = Array.from({ length: 9 }, (_, i) => ({ amount: 100, userId: 'a', createdAt: ago(i) }))
    expect(suggestLimits(rows, now)).toBeNull()
    rows.push({ amount: 5000, userId: 'b', createdAt: ago(1) })
    const s = suggestLimits(rows, now)!
    expect(s.single).toBe(100)
    expect(s.weekly).toBeGreaterThanOrEqual(700)
  })
  it('would wait: one big one, and a split that reaches the weekly limit', () => {
    const rows: ExpRow[] = [
      { amount: 1500, userId: 'a', createdAt: ago(1) },
      { amount: 900, userId: 'b', createdAt: ago(3) }, { amount: 900, userId: 'b', createdAt: ago(2) }, { amount: 900, userId: 'b', createdAt: ago(1) },
      { amount: 900, userId: 'c', createdAt: ago(20) }, { amount: 900, userId: 'c', createdAt: ago(1) },
    ]
    expect(wouldWait(rows, 1000, 0)).toBe(1)
    expect(wouldWait(rows, 1000, 2500)).toBe(2) // a (single) + b's third; c's are 19 days apart
  })
  it('week state', () => {
    expect(weekState(100, 0)).toBe('OK')
    expect(weekState(2400, 3000)).toBe('NEAR')
    expect(weekState(3000, 3000)).toBe('OVER')
  })
})
