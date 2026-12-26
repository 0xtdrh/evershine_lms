import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { expenseChanges, expenseDecisionRefusal, refundNeedsTwo } from '@/lib/treasury/rules'
import { paidFromVerdict } from '@/lib/treasury/paid-from'
import { choices, mayDecide } from '@/lib/treasury/paid-from-decide'
import { restOfCycle } from '@/lib/groups/transfer-calc'
import { heldUntil, priceToBill } from '@/lib/bookings/quote'

describe('S2615 a big cash refund needs two people', () => {
  it('only cash, only above the limit, 0 = every one', () => {
    expect(refundNeedsTwo({ method: 'CASH', amount: 1000 }, { cashRefundFrom: 1000 })).toBe(false)
    expect(refundNeedsTwo({ method: 'CASH', amount: 1000.5 }, { cashRefundFrom: 1000 })).toBe(true)
    expect(refundNeedsTwo({ method: 'WALLET', amount: 9000 }, { cashRefundFrom: 1000 })).toBe(false)
    expect(refundNeedsTwo({ method: 'CASH', amount: 5 }, { cashRefundFrom: 0 })).toBe(true)
  })
})

describe('S2614 an edit of an approved expense', () => {
  const e = { title: 'Rent', amount: '200.00', date: new Date('2026-12-01T00:00:00Z'), paymentSource: 'Cash', notes: null }
  it('a form that sends every field again changes nothing', () => {
    expect(expenseChanges(e, { title: 'Rent', amount: 200, date: new Date('2026-12-01'), paymentSource: 'Cash', notes: '' })).toEqual([])
    expect(expenseChanges(e, { title: 'Rent', amount: 201, date: new Date('2026-12-02') })).toEqual(['amount', 'date'])
  })
  it('the editor does not approve his own edit (Super Admin excepted)', () => {
    const w = { isApproved: false, isDeleted: false, recordedByUserId: 'a', editedById: 'b' }
    expect(expenseDecisionRefusal(w, { id: 'b', role: 'ADMIN' })).toContain('edited')
    expect(expenseDecisionRefusal(w, { id: 'b', role: 'SUPER_ADMIN' })).toBeNull()
    expect(expenseDecisionRefusal(w, { id: 'c', role: 'ADMIN' })).toBeNull()
  })
})

describe('S2616 / S2617 an old expense changed', () => {
  const day = (d: string) => new Date(`${d}T00:00:00Z`)
  const m = { date: day('2026-12-10'), createdAt: day('2026-12-10'), campusId: 'c1', reconciled: false, fromAccountId: 'box', toAccountId: 'box', more: true }
  const at = new Map([['box', 'c1'], ['bank', null]])
  const count = [{ accountId: 'box', date: day('2026-12-08'), createdAt: day('2026-12-08') }]
  it('nothing counted after it: it moves; moved to a day before the count: a person decides', () => {
    expect(paidFromVerdict(m, count, new Set(), at)).toBe('MOVE')
    expect(paidFromVerdict({ ...m, newDate: day('2026-12-07') }, count, new Set(), at)).toBe('COUNTED')
  })
  it('the closed month of the NEW day or branch counts too; decided once = never moves alone', () => {
    expect(paidFromVerdict({ ...m, newDate: day('2026-11-30') }, [], new Set(['2026-11|c1']), at)).toBe('CLOSED')
    expect(paidFromVerdict({ ...m, newCampusId: 'c2' }, [], new Set(['2026-12|c2']), at)).toBe('CLOSED')
    expect(paidFromVerdict({ ...m, settled: true }, [], new Set(), at)).toBe('COUNTED')
  })
  it('the bank is never corrected here; a closed month cannot be put back', () => {
    expect(choices({ verdict: 'BANK', kind: 'EXPENSE' })).toEqual(['KEEP', 'REVERT'])
    expect(choices({ verdict: 'CLOSED', kind: 'EXPENSE' })).toEqual(['KEEP', 'FIX'])
  })
  it('who decides', () => {
    const bm = { company: false, branch: true, all: false, campusIds: ['c1'] }, r = { verdict: 'COUNTED' as const, kind: 'EXPENSE' as const }
    const box = { campusId: 'c1', kind: 'CASH' }
    expect(mayDecide(r, [box], bm)).toBe(true)
    expect(mayDecide(r, [box, { campusId: null, kind: 'BANK' }], bm)).toBe(false)
    expect(mayDecide(r, [{ campusId: 'c2', kind: 'CASH' }], bm)).toBe(false)
    expect(mayDecide({ ...r, verdict: 'CLOSED' }, [box], bm)).toBe(false)
    expect(mayDecide({ ...r, kind: 'SALARY' }, [box], bm)).toBe(false)
    expect(mayDecide({ ...r, verdict: 'CLOSED' }, [{ campusId: null, kind: 'BANK' }], { ...bm, company: true, all: true })).toBe(true)
  })
})

describe('S2506 the rest of the month', () => {
  it('pays only the sessions still to come', () => {
    expect(restOfCycle(800, 8, 0)).toEqual({ amount: 800, sessions: null })
    expect(restOfCycle(800, 8, 3)).toEqual({ amount: 500, sessions: 5 })
    expect(restOfCycle(800, 8, 9)).toEqual({ amount: 0, sessions: 0 })
    expect(restOfCycle(800, null, 3)).toEqual({ amount: 800, sessions: null })
  })
})

describe('S2501 the price of the booking', () => {
  const at = new Date('2026-12-01T10:00:00Z'), on = (d: string) => new Date(`${d}T10:00:00Z`)
  it('kept for the days of the setting, a lower price is always given', () => {
    expect(priceToBill(900, 800, at, 14, on('2026-12-10'))).toBe(800)
    expect(priceToBill(900, 800, at, 14, on('2026-12-16'))).toBe(900)
    expect(priceToBill(700, 800, at, 14, on('2026-12-10'))).toBe(700)
    expect(priceToBill(900, 800, at, 0, on('2026-12-02'))).toBe(900)
    expect(priceToBill(900, null, null, 14)).toBe(900)
    expect(heldUntil(at, 14)?.toISOString().slice(0, 10)).toBe('2026-12-15')
  })
})
