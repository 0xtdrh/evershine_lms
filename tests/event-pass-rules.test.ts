import { describe, expect, it } from 'vitest'
import { addMonths, applyPass, cleanPassSettings, passProblem, sellable, statusAfter, unitOf } from '@/lib/events/pass-rules'

const P = { kind: 'PASS', status: 'ACTIVE', count: 5, used: 1, validUntil: '2027-06-30', eventId: null, maxTicket: null }

describe('S1402 / S1403: the events pass and the gift ticket', () => {
  it('a pass is not sold while its price is 0; the default has one pack at 0', () => {
    const s = cleanPassSettings(null)
    expect(s.packs[0].price).toBe(0)
    expect(sellable(s.packs[0])).toBe(false)
    expect(sellable({ ...s.packs[0], price: 500 })).toBe(true)
    expect(cleanPassSettings({ packs: [{ key: 'a', ar: 'xx', count: 5, price: 1, months: 1 }, { key: 'a', ar: 'yy', count: 5, price: 1, months: 1 }] }).packs[0].ar).toBe('كارنيه 5 فعاليات')
  })
  it('one use is worth the price over the count', () => { expect(unitOf({ price: 500, count: 3 })).toBe(166.67) })
  it('ends on the same day N months later (or the month\'s last day)', () => {
    expect(addMonths('2026-12-21', 6)).toBe('2027-06-21')
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
  })
  it('says why it cannot pay', () => {
    expect(passProblem(P, { id: 'e1' }, '2027-01-01')).toBeNull()
    expect(passProblem({ ...P, status: 'WAITING' }, { id: 'e1' }, '2027-01-01')?.ar).toContain('ماتدفعش')
    expect(passProblem(P, { id: 'e1' }, '2027-07-01')?.ar).toContain('انتهى')
    expect(passProblem({ ...P, used: 5 }, { id: 'e1' }, '2027-01-01')?.ar).toContain('فاضلة')
    expect(passProblem({ ...P, kind: 'GIFT', eventId: 'e2' }, { id: 'e1' }, '2027-01-01')?.ar).toContain('تانية')
  })
  it('pays only children inside its limit, as many as are left; adults and free seats stay', () => {
    const rows = [{ kind: 'CHILD', amount: 200 }, { kind: 'CHILD', amount: 400 }, { kind: 'ADULT', amount: 50 }, { kind: 'CHILD', amount: 0 }, { kind: 'CHILD', amount: 150 }]
    const a = applyPass(rows, 5, 300)
    expect(a.rows.map((r) => r.amount)).toEqual([0, 400, 50, 0, 0])
    expect(a.uses).toBe(2)
    expect(applyPass(rows, 1, null).uses).toBe(1)
  })
  it('becomes USED at the last use and ACTIVE again when one comes back', () => {
    expect(statusAfter({ status: 'ACTIVE', count: 2, used: 2 })).toBe('USED')
    expect(statusAfter({ status: 'USED', count: 2, used: 1 })).toBe('ACTIVE')
    expect(statusAfter({ status: 'EXPIRED', count: 2, used: 1 })).toBe('EXPIRED')
  })
})
