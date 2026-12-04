import { describe, expect, it } from 'vitest'
import { forecastNext, howText, profitability, rollup, whatIf, type Unit } from '@/lib/profit/rules'

const U = (key: string, o: Partial<Unit>): Unit => ({ key, branchId: 'b1', income: 0, teacherPay: 0, partnerShare: 0, direct: [], hours: 0, students: 0, sessions: 0, ...o })

describe('profitability (step 4, owner 4/12)', () => {
  const units = [
    U('g1', { income: 6000, teacherPay: 1500, hours: 6, students: 10, sessions: 8, pricePerStudent: 600, direct: [{ label: 'Kits', amount: 300 }], dims: { course: 'Robotics', instructor: 't1' } }),
    U('g2', { income: 2000, teacherPay: 800, hours: 34, students: 4, sessions: 8, pricePerStudent: 500, dims: { course: 'Robotics', instructor: 't2' } }),
    U('g3', { branchId: 'b2', income: 2000, teacherPay: 500, partnerShare: 400, hours: 4, students: 5, sessions: 4, dims: { course: 'Coding', instructor: 't1' } }),
  ]
  const res = profitability({ units, branchCosts: { b1: [{ label: 'Rent', amount: 8000 }], b2: [] }, companyCosts: [{ label: 'Ads', amount: 1000 }] })
  const g1 = res.find((r) => r.key === 'g1')!

  it('branch costs by room hours, company costs by income, direct on the group — each line says how', () => {
    const rent = g1.lines.find((l) => l.label === 'Rent')!
    expect(rent.amount).toBe(1200) // 6 of 40 h = 15% of 8,000
    expect(howText(rent, 'ar')).toBe('6 ساعة من 40 = 15% من 8,000 = 1,200')
    expect(g1.lines.find((l) => l.label === 'Ads')!.amount).toBe(600) // 6,000 of 10,000 income
    expect(g1.lines.find((l) => l.label === 'Kits')!.amount).toBe(300)
    expect(g1.costs).toBe(1500 + 300 + 1200 + 600)
    expect(g1.profit).toBe(6000 - 3600)
    expect(g1.margin).toBe(40)
    expect(g1.breakEven).toBe(6) // 3,600 / 600
  })
  it('the costs of a pool add up to the pool; a group that loses money is flagged', () => {
    const rentAll = res.flatMap((r) => r.lines).filter((l) => l.label === 'Rent').reduce((a, l) => a + l.amount, 0)
    expect(rentAll).toBe(8000)
    expect(res.find((r) => r.key === 'g2')!.flag).toBe('LOSS')
    expect(res.find((r) => r.key === 'g3')!.lines.some((l) => l.kind === 'PARTNER')).toBe(true)
  })
  it('rolls up by course / instructor / branch with merged lines', () => {
    const byCourse = rollup(units, res, 'course')
    const rob = byCourse.find((r) => r.key === 'Robotics')!
    expect(rob.count).toBe(2)
    expect(rob.income).toBe(8000)
    expect(rob.lines.filter((l) => l.label === 'Rent')).toHaveLength(1)
    expect(rob.lines.find((l) => l.label === 'Rent')!.amount).toBe(8000)
    expect(rollup(units, res, 'branch').map((r) => r.key).sort()).toEqual(['b1', 'b2'])
  })
  it('what if: more students or another price', () => {
    expect(whatIf(units[1], res.find((r) => r.key === 'g2')!, { students: 10 }).income).toBe(5000)
    expect(whatIf(units[0], g1, { price: 700 }).profit).toBe(7000 - 3600)
  })
})

describe('forecastNext', () => {
  it('nothing → null; flat → the same; rising → a bit more; never below 0 for positive series', () => {
    expect(forecastNext([])).toBeNull()
    expect(forecastNext([1000, 1000, 1000])).toBe(1000)
    expect(forecastNext([1000, 2000, 3000])!).toBeGreaterThan(2000)
    expect(forecastNext([3000, 1000, 0])).toBeGreaterThanOrEqual(0)
    expect(forecastNext([-500, -800, -900])!).toBeLessThan(0)
  })
})

describe('shares keep every unit when a basis is all zero', () => {
  it('a branch with no hours splits its rent equally', () => {
    const r = profitability({ units: [U('a', { income: 100 }), U('b', { income: 100 })], branchCosts: { b1: [{ label: 'Rent', amount: 1000 }] }, companyCosts: [] })
    expect(r.map((x) => x.costs)).toEqual([500, 500])
  })
})
