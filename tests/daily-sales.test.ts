import { describe, expect, it } from 'vitest'
import { cleanSales, nextPeriod, priceFor, subState, trialPeriod } from '@/lib/daily/sales-rules'

describe('N3 selling Nova Daily', () => {
  it('off by default, no plan sold until a price is set', () => {
    const s = cleanSales({})
    expect(s.on).toBe(false); expect(s.trialDays).toBe(7)
    expect(priceFor(s, 'M1', false)).toBeNull()
  })
  it('sibling discount only when another child has a paid period running', () => {
    const s = cleanSales({ prices: { M1: 200, M3: 500, Y1: 0 }, siblingPct: 25 })
    expect(priceFor(s, 'M1', false)).toBe(200); expect(priceFor(s, 'M1', true)).toBe(150); expect(priceFor(s, 'Y1', true)).toBeNull()
  })
  it('a trial of 7 days ends on day 7; a paid period follows the running one without losing days', () => {
    expect(trialPeriod('2026-12-22', 7)).toEqual({ fromDay: '2026-12-22', toDay: '2026-12-28' })
    expect(nextPeriod('2026-12-28', '2026-12-22', 'M1')).toEqual({ fromDay: '2026-12-29', toDay: '2027-01-28' })
    expect(nextPeriod(null, '2027-01-31', 'M1')).toEqual({ fromDay: '2027-01-31', toDay: '2027-02-27' })
    expect(nextPeriod('2026-11-01', '2026-12-22', 'M3').fromDay).toBe('2026-12-22')
  })
  it('state: active / waiting / trial used once', () => {
    const st = subState([{ kind: 'TRIAL', status: 'ACTIVE', fromDay: '2026-12-01', toDay: '2026-12-07' }, { kind: 'PAID', status: 'WAITING', fromDay: '2026-12-08', toDay: '2027-01-07' }], '2026-12-10')
    expect(st).toMatchObject({ active: false, waiting: true, trialUsed: true })
    expect(subState([{ kind: 'PAID', status: 'ACTIVE', fromDay: '2026-12-08', toDay: '2027-01-07' }], '2026-12-10')).toMatchObject({ active: true, kind: 'PAID', until: '2027-01-07' })
  })
})
