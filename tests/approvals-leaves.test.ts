import { describe, expect, it } from 'vitest'
import { decide, deputySchema, limitFor, limitsSchema, onlyOne, within } from '@/lib/approvals/rules'
import { balanceOf, LEAVE_DEFAULTS, leaveDays, yearAllowance } from '@/lib/leaves/balance-rules'

describe('approval limits (S2683)', () => {
  const t = limitsSchema.parse({ ADMIN: { REFUND: 500 }, 'T:title1': { REFUND: 0 } })
  it('the job title wins over the role; the owner has no limit; nothing written = no limit', () => {
    expect(limitFor(t, { role: 'ADMIN' }, 'REFUND')).toBe(500)
    expect(limitFor(t, { role: 'ADMIN', titleId: 'title1' }, 'REFUND')).toBe(0)
    expect(limitFor(t, { role: 'ADMIN', titleId: 'title1' }, 'EXPENSE')).toBeNull()
    expect(limitFor(t, { role: 'SUPER_ADMIN' }, 'REFUND')).toBeNull()
    expect([within(500, 500), within(500, 500.01), within(null, 9e6)]).toEqual([true, false, true])
  })
  it('own right first, then in the name of the person he stands in for, up to that amount', () => {
    const as = [{ userId: 'boss', max: 300 }]
    expect(decide({ own: true, ownLimit: 100, amount: 80, standsFor: as })).toEqual({ ok: true, onBehalfOf: null })
    expect(decide({ own: true, ownLimit: 100, amount: 200, standsFor: as })).toEqual({ ok: true, onBehalfOf: 'boss' })
    expect(decide({ own: false, ownLimit: null, amount: 400, standsFor: as })).toMatchObject({ ok: false, why: 'OVER_LIMIT' })
    expect(decide({ own: false, ownLimit: null, amount: null, standsFor: as })).toEqual({ ok: true, onBehalfOf: 'boss' })
    expect(decide({ own: false, ownLimit: null, amount: 1, standsFor: [] })).toMatchObject({ ok: false, why: 'NO_RIGHT' })
  })
  it('a stand-in form: another person, real days, an amount with every money power', () => {
    const v = { userId: 'user-1', deputyId: 'user-2', fromDate: '2027-01-02', toDate: '2027-01-05' }
    expect(deputySchema.safeParse(v).success).toBe(true)
    expect(deputySchema.safeParse({ ...v, deputyId: 'user-1' }).success).toBe(false)
    expect(deputySchema.safeParse({ ...v, toDate: '2027-01-01' }).success).toBe(false)
    expect(deputySchema.safeParse({ ...v, toDate: '2027-06-01' }).success).toBe(false)
    expect(deputySchema.safeParse({ ...v, powers: ['refunds:approve'] }).success).toBe(false)
    expect(deputySchema.safeParse({ ...v, powers: ['leaves:approve'] }).success).toBe(true)
  })
  it('what only one person can do (S2730)', () => {
    expect([...onlyOne([{ key: 'a', holders: ['x', 'x'] }, { key: 'b', holders: ['x', 'y'] }, { key: 'c', holders: [] }]).entries()]).toEqual([['x', [{ key: 'a', holders: ['x', 'x'] }]]])
  })
})

describe('leave balance (S2731)', () => {
  const none = new Set<string>()
  it('weekly days off and holidays are not taken; a leave over New Year counts in its own year', () => {
    expect(leaveDays({ from: '2027-01-01', to: '2027-01-07' }, '2027', LEAVE_DEFAULTS, none)).toBe(6) // 1 Jan 2027 is a Friday
    expect(leaveDays({ from: '2027-01-01', to: '2027-01-07' }, '2027', LEAVE_DEFAULTS, new Set(['2027-01-07']))).toBe(5)
    expect(leaveDays({ from: '2026-12-30', to: '2027-01-03' }, '2026', LEAVE_DEFAULTS, none)).toBe(2)
    expect(leaveDays({ from: '2026-12-30', to: '2027-01-03' }, '2027', LEAVE_DEFAULTS, none)).toBe(2)
  })
  it('the first year counts the months left; sick days are not taken; waiting ones are', () => {
    expect([yearAllowance(21, '2027', null), yearAllowance(24, '2027', '2027-07-15'), yearAllowance(21, '2027', '2028-01-01')]).toEqual([21, 12, 0])
    const rows = [{ type: 'CASUAL', from: '2027-02-01', to: '2027-02-03', status: 'APPROVED' }, { type: 'SICK', from: '2027-03-01', to: '2027-03-03', status: 'APPROVED' }, { type: 'OTHER', from: '2027-04-04', to: '2027-04-04', status: 'PENDING' }]
    expect(balanceOf(rows, { year: '2027', days: 21, hireDate: null }, LEAVE_DEFAULTS, none)).toEqual({ year: '2027', allowance: 21, used: 3, waiting: 1, left: 17 })
  })
})
