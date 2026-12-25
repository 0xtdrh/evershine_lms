import { describe, expect, it } from 'vitest'
import { needsManager } from '@/lib/discounts/hand-rules'
import { transferNumbers } from '@/lib/fees/receipt-repeat-rules'

describe('S2670: a hand-typed discount above the limit waits for a manager', () => {
  const inv = (subtotal: number, discount: number) => ({ subtotal, discount })
  it('10% passes, more waits; a manager never waits', () => {
    expect(needsManager('SECRETARY', 10, inv(1000, 100))).toBe(false)
    expect(needsManager('SECRETARY', 10, inv(1000, 101))).toBe(true)
    expect(needsManager('ACCOUNTANT', 0, inv(1000, 1))).toBe(true)
    for (const r of ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']) expect(needsManager(r, 10, inv(1000, 1000))).toBe(false)
  })
  it('an edit that keeps or lowers it is not asked again; taking an item off to make it bigger is', () => {
    expect(needsManager('ACCOUNTANT', 10, inv(1000, 300), inv(1000, 300))).toBe(false)
    expect(needsManager('ACCOUNTANT', 10, inv(1000, 200), inv(1000, 300))).toBe(false)
    expect(needsManager('ACCOUNTANT', 10, inv(1000, 301), inv(1000, 300))).toBe(true)
    expect(needsManager('ACCOUNTANT', 10, inv(400, 100), inv(1000, 100))).toBe(true)
  })
})

describe('S2669: the transfer number inside a text', () => {
  it('finds it in Arabic digits and with letters; leaves mobiles, dates and short numbers', () => {
    expect(transferNumbers('رقم العملية ١٢٣٤٥٦٧٨٩٠١٢')).toEqual(['123456789012'])
    expect(transferNumbers('ref FT25123456789 thanks')).toEqual(['FT25123456789'])
    expect(transferNumbers('من 01012345678 يوم 20261225 مبلغ 1500')).toEqual([])
    expect(transferNumbers('MANUAL_PROOF')).toEqual([])
    expect(transferNumbers(null)).toEqual([])
  })
})
