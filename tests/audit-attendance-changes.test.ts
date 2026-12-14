import { describe, expect, it } from 'vitest'
import { attendanceChanges, changedEnrollments, namedChanges } from '@/lib/attendance/old-date'

describe('change log: a late attendance correction', () => {
  const row = { date: '2026-03-02', count: 2, oldDate: true, changed: attendanceChanges(new Map([['e1', 'ABSENT']]), [{ studentEnrollmentId: 'e1', status: 'PRESENT' }, { studentEnrollmentId: 'e2', status: 'LATE' }]) }
  it('reads «student: before → after» (the list crashed the page, final test 14/12)', () => {
    expect(changedEnrollments(row)).toEqual(['e1', 'e2'])
    expect(namedChanges(row, new Map([['e1', 'مريم عبد الله']]))).toMatchObject({ changed: { 'مريم عبد الله': ['ABSENT', 'PRESENT'], e2: [null, 'LATE'] } })
  })
  it('leaves every other row as it is', () => {
    const other = { changed: { status: ['A', 'B'] } }
    expect(namedChanges(other, new Map())).toBe(other)
    expect(namedChanges(null, new Map())).toBe(null)
    expect(changedEnrollments(other)).toEqual([])
  })
})
