/** S640 «next month's money» — pure maths (lib/portal/next-month-calc.ts). */
import { describe, expect, it } from 'vitest'
import { nextMonthMoney, showNextMonth } from '@/lib/portal/next-month-calc'

describe('nextMonthMoney', () => {
  it('price − discounts + fees; the wallet pays what it can', () => {
    const m = nextMonthMoney(800, [{ name: 'إخوات', amount: 80 }], [{ name: 'منصة', amount: 50 }], 300)
    expect([m.discount, m.total, m.covered, m.toPay]).toEqual([80, 770, 300, 470])
  })
  it('a wallet bigger than the invoice covers all; nothing to pay', () => {
    const m = nextMonthMoney(500, [], [], 900)
    expect([m.total, m.covered, m.toPay]).toEqual([500, 500, 0])
  })
  it('discounts never go above the price; a negative wallet (debt) counts as 0', () => {
    const m = nextMonthMoney(300, [{ name: 'a', amount: 250 }, { name: 'b', amount: 200 }], [], -40)
    expect([m.discount, m.total, m.wallet, m.toPay]).toEqual([300, 0, 0, 0])
  })
  it('empty lines are dropped', () => {
    expect(nextMonthMoney(100, [{ name: 'x', amount: 0 }], [{ name: 'y', amount: 0 }], 0).discounts).toEqual([])
  })
})

describe('showNextMonth', () => {
  it('only while «continuing?» is open (not NO), monthly course, group running', () => {
    expect(showNextMonth({ renewal: 'PENDING', pricingType: 'MONTHLY', groupActive: true })).toBe(true)
    expect(showNextMonth({ renewal: 'YES', pricingType: 'MONTHLY', groupActive: true })).toBe(true)
    expect(showNextMonth({ renewal: 'NO', pricingType: 'MONTHLY', groupActive: true })).toBe(false)
    expect(showNextMonth({ renewal: null, pricingType: 'MONTHLY', groupActive: true })).toBe(false)
    expect(showNextMonth({ renewal: 'YES', pricingType: 'FULL_LEVEL', groupActive: true })).toBe(false)
    expect(showNextMonth({ renewal: 'YES', pricingType: 'MONTHLY', groupActive: false })).toBe(false)
  })
})
