import { describe, expect, it } from 'vitest'
import { isDay, qDate, qDay, qFieldEnum, qInt } from '@/lib/http/query'

describe('reading the address safely (night hunt 7/12)', () => {
  it('numbers: nonsense → default, kept inside the limits', () => {
    expect(qInt('abc', 20, 1, 100)).toBe(20)
    expect(qInt(null, 20)).toBe(20)
    expect(qInt('-3', 1)).toBe(1)
    expect(qInt('5000', 20, 1, 100)).toBe(100)
    expect(qInt('7.9', 1)).toBe(7)
  })
  it('days: only real calendar days', () => {
    expect(isDay('2026-12-07')).toBe(true)
    expect(isDay('2026-99-99')).toBe(false)
    expect(isDay('2026-02-30')).toBe(false)
    expect(qDay('bad')).toBeUndefined()
    expect(qDate('notadate')).toBeUndefined()
    expect(qDate('2026-12-07T10:00:00Z')?.toISOString()).toBe('2026-12-07T10:00:00.000Z')
  })
  it('status: only values of the database enum', () => {
    expect(qFieldEnum('AdmissionRequest', 'status', 'PENDING')).toBe('PENDING')
    expect(qFieldEnum('AdmissionRequest', 'status', 'NOPE')).toBeUndefined()
    expect(qFieldEnum('AdmissionRequest', 'status', '')).toBeUndefined()
  })
})

describe('a wrong model or field name in a route', () => {
  it('never passes the value on', () => {
    expect(qFieldEnum('StaffApplication', 'status', 'PENDING')).toBeUndefined()
    expect(qFieldEnum('StaffApplicationRequest', 'status', 'PENDING')).toBe('PENDING')
  })
})
