import { describe, expect, it } from 'vitest'
import { leaveAbsenceId, leaveDaysFrom, monthOfLeave } from '@/lib/leaves/rules'

const d = (s: string) => new Date(`${s}T00:00:00.000Z`)

describe('staff leaves (S2674, S2687)', () => {
  it('only the days that are not over', () => {
    expect(leaveDaysFrom(d('2026-12-30'), d('2027-01-02'), '2026-12-25')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(leaveDaysFrom(d('2026-12-20'), d('2026-12-26'), '2026-12-25')).toEqual(['2026-12-25', '2026-12-26'])
    expect(leaveDaysFrom(d('2026-12-20'), d('2026-12-24'), '2026-12-25')).toEqual([])
    expect(leaveDaysFrom(d('2026-12-25'), d('2026-12-25'), '2026-12-25')).toEqual(['2026-12-25'])
  })
  it('one id per leave and day', () => expect(leaveAbsenceId('abc', '2026-12-25')).toBe('lv-abc-2026-12-25'))
  it('the month is the month of the leave, also over the year end', () => {
    expect(monthOfLeave(d('2026-12-31'))).toEqual({ from: d('2026-12-01'), before: d('2027-01-01') })
  })
})
