/** S639 «do it at home» — pure rules (lib/home-activity/rules.ts). */
import { describe, expect, it } from 'vitest'
import { offSet, readHomeActivity, toggleOff } from '@/lib/home-activity/rules'

describe('readHomeActivity', () => {
  it('keeps a written activity, empty extras become null', () => {
    expect(readHomeActivity({ textAr: 'ابنوا برج من 10 مكعبات', askAr: '', textEn: null })).toEqual({ textAr: 'ابنوا برج من 10 مكعبات', textEn: null, askAr: null, askEn: null })
  })
  it('bad or empty data never reaches a family', () => {
    expect(readHomeActivity(null)).toBeNull()
    expect(readHomeActivity({ textAr: 'ok' })).toBeNull()
    expect(readHomeActivity({ textAr: 'x'.repeat(601) })).toBeNull()
    expect(readHomeActivity('text')).toBeNull()
  })
})

describe('switching it off for a group', () => {
  it('adds / removes a session number, sorted, no repeats, junk ignored', () => {
    expect(toggleOff([3, 1], 2, true)).toEqual([1, 2, 3])
    expect(toggleOff([1, 2, 3], 2, false)).toEqual([1, 3])
    expect(toggleOff([2], 2, true)).toEqual([2])
    expect([...offSet(['x', 0, -1, 2.5, 4])]).toEqual([4])
    expect([...offSet(null)]).toEqual([])
  })
})
