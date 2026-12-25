import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { moneyOf } from '@/lib/students/money-summary'

const inv = (status: string, total: number, paid: number, due = '2027-01-01') => ({ status, totalAmount: total, paidAmount: paid, dueDate: new Date(`${due}T00:00:00Z`) })
const T = '2026-12-25'

/** S2544: found on the test copy — 850 invoice, 500 taken by mistake and voided → the profile said «total 0, left 500». */
describe('what a student owes comes from his invoices (S2544)', () => {
  it('a voided payment leaves the whole invoice owed', () => {
    expect(moneyOf([inv('ISSUED', 850, 0)], T)).toEqual({ totalFeeAmount: 850, paidAmount: 0, dueAmount: 850, feeStatus: 'PENDING' })
  })
  it('part paid / paid / late / cancelled', () => {
    expect(moneyOf([inv('PARTIALLY_PAID', 850, 500)], T)).toMatchObject({ dueAmount: 350, feeStatus: 'PARTIALLY_PAID' })
    expect(moneyOf([inv('PAID', 850, 850)], T)).toMatchObject({ dueAmount: 0, feeStatus: 'PAID' })
    expect(moneyOf([inv('PAID', 850, 850), inv('ISSUED', 600, 0, '2026-12-24')], T)).toMatchObject({ dueAmount: 600, feeStatus: 'OVERDUE' })
    expect(moneyOf([inv('ISSUED', 600, 0, '2026-12-25')], T).feeStatus).toBe('PENDING')
    expect(moneyOf([inv('CANCELLED', 850, 0), inv('DRAFT', 100, 0)], T)).toMatchObject({ totalFeeAmount: 0, dueAmount: 0, feeStatus: 'PENDING' })
  })
  it('no crumbs from thirds (33.33 × 3)', () => {
    expect(moneyOf([inv('ISSUED', 33.33, 0), inv('ISSUED', 33.33, 0), inv('ISSUED', 33.34, 0)], T).dueAmount).toBe(100)
  })
})
