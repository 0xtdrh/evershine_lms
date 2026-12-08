import { describe, expect, it } from 'vitest'
import { expenseDecisionRefusal, expenseNeedsApproval } from '@/lib/treasury/rules'

const on = { expenseApprovalOn: true, expenseApprovalFrom: 1000 }

describe('owner 7/12 — big expenses wait for a second person', () => {
  it('waits from the set amount (inclusive), not below', () => {
    expect(expenseNeedsApproval(999.99, 'ACCOUNTANT', on)).toBe(false)
    expect(expenseNeedsApproval(1000, 'ACCOUNTANT', on)).toBe(true)
    expect(expenseNeedsApproval(50_000, 'ADMIN', on)).toBe(true)
  })
  it('Super Admin never waits; switched off never waits', () => {
    expect(expenseNeedsApproval(50_000, 'SUPER_ADMIN', on)).toBe(false)
    expect(expenseNeedsApproval(50_000, 'ACCOUNTANT', { ...on, expenseApprovalOn: false })).toBe(false)
  })
  it('limit 0 = every expense waits; a broken limit never blocks', () => {
    expect(expenseNeedsApproval(1, 'ACCOUNTANT', { ...on, expenseApprovalFrom: 0 })).toBe(true)
    expect(expenseNeedsApproval(1, 'ACCOUNTANT', { ...on, expenseApprovalFrom: Number.NaN })).toBe(false)
  })
  it('the recorder can not decide their own, except Super Admin', () => {
    const e = { isApproved: false, isDeleted: false, recordedByUserId: 'u1' }
    expect(expenseDecisionRefusal(e, { id: 'u1', role: 'ADMIN' })).toMatch(/Another person/)
    expect(expenseDecisionRefusal(e, { id: 'u1', role: 'SUPER_ADMIN' })).toBeNull()
    expect(expenseDecisionRefusal(e, { id: 'u2', role: 'ADMIN' })).toBeNull()
  })
  it('an approved or removed expense is not decided again', () => {
    expect(expenseDecisionRefusal({ isApproved: true, isDeleted: false, recordedByUserId: 'u1' }, { id: 'u2', role: 'ADMIN' })).toMatch(/Already/)
    expect(expenseDecisionRefusal({ isApproved: false, isDeleted: true, recordedByUserId: 'u1' }, { id: 'u2', role: 'ADMIN' })).toMatch(/removed/)
  })
})

describe('owner 8/12 — weekly limit per person', () => {
  const s = { expenseApprovalOn: true, expenseApprovalFrom: 1000, expenseWeeklyFrom: 3000 }
  it('small expenses wait once the last 7 days reach the weekly limit', () => {
    expect(expenseNeedsApproval(900, 'ACCOUNTANT', s, 1000)).toBe(false)
    expect(expenseNeedsApproval(900, 'ACCOUNTANT', s, 2100)).toBe(true)
  })
  it('0 = no weekly limit; Super Admin never waits', () => {
    expect(expenseNeedsApproval(900, 'ACCOUNTANT', { ...s, expenseWeeklyFrom: 0 }, 99_000)).toBe(false)
    expect(expenseNeedsApproval(900, 'SUPER_ADMIN', s, 99_000)).toBe(false)
  })
})
