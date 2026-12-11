import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { reserveRunning, splitProfit } from '@/lib/finance/reserve'

const row = (id: string, campusId: string | null, periodLabel: string, amount: number, day: string) =>
  ({ id, campusId, periodLabel, contributionAmount: amount, transactionDate: new Date(day) })

describe('S840 reserve fund rules', () => {
  it('a loss month gives 0 to the owner, his draw and the reserve; the loss stays in «remaining»', () => {
    expect(splitProfit(-10000, 20)).toEqual({ allocation: 0, reserve: 0, draw: 0, remaining: -10000 })
    expect(splitProfit(0, 20).reserve).toBe(0)
  })
  it('a profit month: share = %, reserve 25 %, draw 75 % (or the reserve asked)', () => {
    expect(splitProfit(10000, 20)).toEqual({ allocation: 2000, reserve: 500, draw: 1500, remaining: 8000 })
    expect(splitProfit(10000, 20, 800)).toMatchObject({ reserve: 800, draw: 1200 })
  })
  it('one period counts once: the company statement wins over the branch ones; a branch-only month counts', () => {
    const r = reserveRunning([
      row('a', null, 'June', 1000, '2026-07-01'),
      row('b', 'c1', 'June', 400, '2026-07-02'),
      row('c', 'c1', 'July', 750, '2026-08-01'),
    ])
    expect(r.balance).toBe(1750)
    expect(r.byId.get('b')?.counted).toBe(false)
    expect(r.byId.get('c')?.running).toBe(1750)
  })
  it('an old minus row (loss month before the rule) counts as 0', () => {
    expect(reserveRunning([row('a', null, 'June', 1000, '2026-07-01'), row('d', null, 'Aug', -300, '2026-09-01')]).balance).toBe(1000)
  })
  it('running totals follow the dates even when an old month was regenerated last', () => {
    const r = reserveRunning([row('new', null, 'July', 200, '2026-08-01'), row('old', null, 'June', 100, '2026-12-01')])
    expect(r.byId.get('new')?.running).toBe(200)
    expect(r.byId.get('old')?.running).toBe(300)
  })
  it('one branch asked: its own rows (for following it)', () => {
    const r = reserveRunning([row('a', null, 'June', 1000, '2026-07-01'), row('b', 'c1', 'June', 400, '2026-07-02')], 'c1')
    expect(r.balance).toBe(400)
  })
})
