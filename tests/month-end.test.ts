import { describe, expect, it } from 'vitest'
import { validUntil } from '@/lib/cards/rules'

describe('hunt 8/12: adding months stays inside a shorter month', () => {
  it('31 Jan + 1 month = 28 Feb (not 3 March)', () => {
    expect(validUntil(new Date('2026-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2026-02-28')
  })
  it('31 Jan 2028 + 1 month = 29 Feb (leap year)', () => {
    expect(validUntil(new Date('2028-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2028-02-29')
  })
  it('a normal day keeps its day', () => {
    expect(validUntil(new Date('2026-03-15T00:00:00Z'), 2).toISOString().slice(0, 10)).toBe('2026-05-15')
  })
})
