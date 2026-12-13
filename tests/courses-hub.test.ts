/** The one page for courses (owner 13/12): what is missing, and for whom. */
import { describe, expect, it } from 'vitest'
import { isHubTab, missingOf, newLevels, priceRange, type HubItemCore, type HubLevel } from '@/lib/courses/hub-rules'

const level = (v: Partial<HubLevel> = {}): HubLevel => ({ id: 'l1', subjectId: 's', course: 'C', name: 'Level 1', order: 1, isActive: true, months: 2, sessions: 8, pricingType: 'MONTHLY', price: 850, groups: 0, curriculum: { published: 1, lessons: 8, draft: false, review: false }, ...v })
const item = (v: Partial<HubItemCore> = {}): HubItemCore => ({ kind: 'TRACK', minAge: 4, maxAge: 7, levels: [level()], listing: { show: true, hasImage: true, hasVideo: false, hasSummary: true, outcomes: 3, slug: 'x' }, ...v })
const all = { levels: true, curriculum: true, display: true }
const keys = (i: HubItemCore, r = all) => missingOf(i, r).map((m) => m.key)

describe('what a course is missing', () => {
  it('a complete course has nothing', () => expect(keys(item())).toEqual([]))
  it('an empty one lists everything that can be done now', () => {
    expect(keys(item({ levels: [], minAge: null, maxAge: null, listing: null }))).toEqual(['noLevels', 'noAges', 'noSummary', 'noOutcomes', 'noImage', 'notShown'])
  })
  it('the first level without a curriculum is named on its own; the others are counted', () => {
    const none = { published: null, lessons: 0, draft: false, review: false }
    const r = missingOf(item({ levels: [level({ curriculum: none }), level({ id: 'l2', curriculum: none }), level({ id: 'l3', curriculum: none })] }), all)
    expect(r).toEqual([{ key: 'firstCurriculum', tab: 'curriculum' }, { key: 'moreCurriculum', tab: 'curriculum', count: 2 }])
  })
  it('stopped levels do not count', () => expect(keys(item({ levels: [level(), level({ id: 'l2', isActive: false, price: null })] }))).toEqual([]))
  it('a person sees only what they may do', () => {
    expect(keys(item({ levels: [level({ price: null })], listing: null }), { levels: false, curriculum: true, display: false })).toEqual([])
  })
})

it('one price line', () => {
  expect(priceRange([level(), level({ price: 1200, pricingType: 'FULL_LEVEL' }), level({ price: 5, isActive: false })])).toEqual({ min: 850, max: 1200, per: 'MIXED' })
  expect(priceRange([level({ price: null })])).toBeNull()
})
it('the levels of a new course, and the tabs', () => {
  expect(newLevels(3).map((l) => l.name)).toEqual(['Level 1', 'Level 2', 'Level 3'])
  expect(newLevels(99)).toHaveLength(24)
  expect([isHubTab('levels'), isHubTab('x')]).toEqual([true, false])
})
