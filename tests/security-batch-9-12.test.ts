import { describe, expect, it } from 'vitest'
import { massAlertDue, MASS_LIMITS } from '@/lib/sensitive/rules'
import { lockEndsAt, MAX_FAILS_PER_ACCOUNT, MAX_FAILS_PER_DEVICE } from '@/lib/login-throttle'

describe('S487 many parent numbers / exports in a day', () => {
  it('tells once, exactly at the limit; medical views never', () => {
    expect(massAlertDue('PHONE', MASS_LIMITS.PHONE! - 1)).toBe(false)
    expect(massAlertDue('PHONE', MASS_LIMITS.PHONE!)).toBe(true)
    expect(massAlertDue('PHONE', MASS_LIMITS.PHONE! + 1)).toBe(false)
    expect(massAlertDue('EXPORT', MASS_LIMITS.EXPORT!)).toBe(true)
    expect(massAlertDue('MEDICAL', 30)).toBe(false)
  })
})

describe('S657 lock the device, not the account', () => {
  it('a device pauses after 5, the whole account only after 15 (many devices)', () => {
    expect(MAX_FAILS_PER_DEVICE).toBe(5)
    expect(MAX_FAILS_PER_ACCOUNT).toBeGreaterThan(MAX_FAILS_PER_DEVICE)
    const now = Date.now()
    const five = Array.from({ length: 5 }, (_, i) => new Date(now - i * 1000))
    expect(lockEndsAt(five, MAX_FAILS_PER_DEVICE, now)).not.toBeNull()
    expect(lockEndsAt(five, MAX_FAILS_PER_ACCOUNT, now)).toBeNull()
  })
})

import { attendanceChanges, daysBefore, isOldAttendanceDay } from '@/lib/attendance/old-date'
describe('S480 attendance on an old day', () => {
  it('more than 14 days back asks; changes list only real changes', () => {
    expect(daysBefore('2026-12-01', '2026-12-09')).toBe(8)
    expect(isOldAttendanceDay('2026-11-25', '2026-12-09')).toBe(false)
    expect(isOldAttendanceDay('2026-11-24', '2026-12-09')).toBe(true)
    expect(isOldAttendanceDay('bad', '2026-12-09')).toBe(false)
    const before = new Map([['a', 'PRESENT'], ['b', 'ABSENT']])
    expect(attendanceChanges(before, [{ studentEnrollmentId: 'a', status: 'PRESENT' }, { studentEnrollmentId: 'b', status: 'PRESENT' }, { studentEnrollmentId: 'c', status: 'LATE' }]))
      .toEqual([{ enrollmentId: 'b', from: 'ABSENT', to: 'PRESENT' }, { enrollmentId: 'c', from: null, to: 'LATE' }])
  })
})
