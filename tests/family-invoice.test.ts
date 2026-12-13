import { describe, expect, it } from 'vitest'
import { allocate, familyTotals } from '@/lib/family-invoice/rules'

describe('batch B (owner 5/12) — one invoice for the family', () => {
  const inv = [
    { id: 'b', remaining: 500, dueDate: '2026-12-10', partialOk: false },
    { id: 'a', remaining: 300, dueDate: '2026-12-01', partialOk: true },
    { id: 'c', remaining: 400, dueDate: '2026-12-20', partialOk: true },
  ]
  it('oldest first; a no-instalment invoice is paid in full or skipped', () => {
    expect(allocate(inv, 1200)).toEqual([{ id: 'a', amount: 300 }, { id: 'b', amount: 500 }, { id: 'c', amount: 400 }])
    expect(allocate(inv, 600)).toEqual([{ id: 'a', amount: 300 }, { id: 'c', amount: 300 }])
    expect(allocate(inv, 200)).toEqual([{ id: 'a', amount: 200 }])
    expect(allocate(inv, 0)).toEqual([])
  })
  it('totals: open, late today, due this week', () => {
    expect(familyTotals([{ remaining: 300, dueDate: '2026-12-01' }, { remaining: 500, dueDate: '2026-12-08' }, { remaining: 100, dueDate: '2026-12-30', lateAmount: 50 }], '2026-12-05')).toEqual({ open: 900, late: 350, thisWeek: 500 })
  })
  it('an invoice in parts asks this week only for the part due this week (SB05)', () => {
    const parts = [{ left: 320, dueDate: '2026-12-16' }, { left: 240, dueDate: '2026-12-23' }, { left: 240, dueDate: '2026-12-30' }]
    expect(familyTotals([{ remaining: 800, dueDate: '2026-12-16', parts }, { remaining: 800, dueDate: '2026-12-20', parts: null }], '2026-12-14')).toEqual({ open: 1600, late: 0, thisWeek: 1120 })
  })
})
