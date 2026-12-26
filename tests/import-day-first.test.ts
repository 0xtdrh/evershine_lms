import { describe, expect, it } from 'vitest'
import { toUtcDay } from '@/lib/data-exchange/parse'

describe('S2556: a typed date in an attendance sheet is day first', () => {
  it('12/05/2026 is 12 May', () => expect(toUtcDay('12/05/2026')?.toISOString().slice(0, 10)).toBe('2026-05-12'))
  it('ISO, Excel number and nonsense', () => {
    expect(toUtcDay('2026-12-25')?.toISOString().slice(0, 10)).toBe('2026-12-25')
    expect(toUtcDay(46381)?.toISOString().slice(0, 10)).toBe('2026-12-25')
    expect(toUtcDay('31/02/2026')).toBeNull()
  })
})
