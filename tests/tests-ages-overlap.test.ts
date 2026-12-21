import { describe, it, expect } from 'vitest'
import { agesOverlap } from '@/lib/tests/engine'

describe('S934 two track tests for the same ages', () => {
  it('no limits overlap everything', () => { expect(agesOverlap({}, { minAge: 8, maxAge: 12 })).toBe(true) })
  it('6-9 and 10-14 do not overlap', () => { expect(agesOverlap({ minAge: 6, maxAge: 9 }, { minAge: 10, maxAge: 14 })).toBe(false) })
  it('6-10 and 10-14 share 10', () => { expect(agesOverlap({ minAge: 6, maxAge: 10 }, { minAge: 10, maxAge: 14 })).toBe(true) })
})
