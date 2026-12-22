import { describe, expect, it } from 'vitest'
import { balanceOf, canTake, overlaps, passOf, READY_ITEMS, seasonSchema } from '@/lib/nova/store-rules'

describe('G3 store and seasons', () => {
  it('balance never under zero; take rules: off, other place, owned avatar, no stock, not enough', () => {
    expect(balanceOf(100, 130)).toBe(0)
    const item = { active: true, price: 100, stock: 2, campusId: 'A', kind: 'REWARD' }
    const kid = { balance: 150, campusIds: ['A'], ownsAvatar: false }
    expect(canTake(item, kid)).toBe('OK')
    expect(canTake({ ...item, active: false }, kid)).toBe('OFF')
    expect(canTake(item, { ...kid, campusIds: ['B'] })).toBe('NOT_HERE')
    expect(canTake({ ...item, kind: 'AVATAR' }, { ...kid, ownsAvatar: true })).toBe('OWNED')
    expect(canTake({ ...item, stock: 0 }, kid)).toBe('NO_STOCK')
    expect(canTake(item, { ...kid, balance: 99 })).toBe('NOT_ENOUGH')
    expect(canTake({ ...item, campusId: null, stock: null }, kid)).toBe('OK')
  })
  it('ready items have no money discount; free avatars exist', () => {
    expect(READY_ITEMS.every((i) => ['REWARD', 'AVATAR', 'EXTRA'].includes(i.kind))).toBe(true)
    expect(READY_ITEMS.some((i) => i.kind === 'AVATAR' && i.price === 0)).toBe(true)
  })
  it('season pass: tiers from own points, capped', () => {
    expect(passOf(0, 300, 10)).toEqual({ tier: 0, tiers: 10, into: 0, need: 300, done: false })
    expect(passOf(650, 300, 10)).toMatchObject({ tier: 2, into: 50, need: 250 })
    expect(passOf(99999, 300, 10)).toMatchObject({ tier: 10, done: true, need: 0 })
  })
  it('season dates and overlap', () => {
    expect(seasonSchema.safeParse({ nameAr: 'الفضاء', fromDate: '2027-01-01', toDate: '2026-12-01' }).success).toBe(false)
    expect(overlaps({ fromDate: '2027-01-01', toDate: '2027-03-31' }, { fromDate: '2027-03-31', toDate: '2027-06-30' })).toBe(true)
    expect(overlaps({ fromDate: '2027-01-01', toDate: '2027-03-30' }, { fromDate: '2027-03-31', toDate: '2027-06-30' })).toBe(false)
  })
})
