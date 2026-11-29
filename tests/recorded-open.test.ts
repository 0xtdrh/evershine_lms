import { describe, expect, it } from 'vitest'
import { openFits } from '@/lib/recorded/rules'

const course = { openToAll: true, isActive: true, oneTimePrice: 0, subscriptionPrice: null, openCampusIds: null, openTrackIds: null, openMinAge: null, openMaxAge: null, openFrom: null, openUntil: null }
const kid = { active: true, campusId: 'c1', trackIds: ['t1'], age: 9 }
const now = new Date('2026-12-10T10:00:00Z')

describe('9-ب open recorded course — who sees it', () => {
  it('free + open → every active student', () => {
    expect(openFits(course, kid, now)).toBe(true)
    expect(openFits(course, { ...kid, active: false }, now)).toBe(false)
  })
  it('never a paid course, never when switched off', () => {
    expect(openFits({ ...course, oneTimePrice: 100 }, kid, now)).toBe(false)
    expect(openFits({ ...course, subscriptionPrice: 50 }, kid, now)).toBe(false)
    expect(openFits({ ...course, openToAll: false }, kid, now)).toBe(false)
    expect(openFits({ ...course, isActive: false }, kid, now)).toBe(false)
  })
  it('branch, track and age limits', () => {
    expect(openFits({ ...course, openCampusIds: ['c2'] }, kid, now)).toBe(false)
    expect(openFits({ ...course, openCampusIds: ['c1', 'c2'] }, kid, now)).toBe(true)
    expect(openFits({ ...course, openTrackIds: ['t9'] }, kid, now)).toBe(false)
    expect(openFits({ ...course, openMinAge: 10 }, kid, now)).toBe(false)
    expect(openFits({ ...course, openMinAge: 8, openMaxAge: 12 }, kid, now)).toBe(true)
    expect(openFits({ ...course, openMaxAge: 8 }, { ...kid, age: null }, now)).toBe(false)
  })
  it('open between two days (the whole last day counts)', () => {
    expect(openFits({ ...course, openFrom: '2026-12-11' }, kid, now)).toBe(false)
    expect(openFits({ ...course, openUntil: '2026-12-10' }, kid, now)).toBe(true)
    expect(openFits({ ...course, openUntil: '2026-12-09' }, kid, now)).toBe(false)
  })
})
