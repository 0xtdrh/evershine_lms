import { describe, expect, it } from 'vitest'
import { ageOn, checkSpotlight, inAudience, stillShows, type ViewerFacts } from '@/lib/spotlight/rules'

const parent = (o: Partial<ViewerFacts> = {}): ViewerFacts => ({ role: 'PARENT', campusIds: ['c1'], trackIds: ['t1'], levelIds: ['l1'], groupIds: ['g1'], ages: [9], ...o })
const S = (o: Partial<Parameters<typeof stillShows>[0]> = {}) => ({ hideMode: 'CLICK' as const, startsAt: null, endsAt: null, maxViews: null, isActive: true, formId: null, ...o })
const now = new Date('2026-12-01T10:00:00Z')

describe('6-3 «المهم دلوقتي» — rules', () => {
  it('audience: the role, then each filter that is set (place, track, level, group, age)', () => {
    expect(inAudience({ roles: ['PARENT'] }, parent())).toBe(true)
    expect(inAudience({ roles: ['STUDENT'] }, parent())).toBe(false)
    expect(inAudience({ roles: ['PARENT'], groupIds: ['g2'] }, parent())).toBe(false)
    expect(inAudience({ roles: ['PARENT'], trackIds: ['t1'], campusIds: ['c1'] }, parent())).toBe(true)
    expect(inAudience({ roles: ['PARENT'], minAge: 10 }, parent())).toBe(false)
    expect(inAudience({ roles: ['PARENT'], minAge: 6, maxAge: 9 }, parent({ ages: [4, 9] }))).toBe(true)
    expect(inAudience({ roles: ['PUBLIC'], groupIds: ['x'] }, { ...parent(), role: 'PUBLIC' })).toBe(true)
  })
  it('how it goes away: ✕, mandatory, never, at a time, after N views, answered form', () => {
    expect(stillShows(S(), { views: 2, closedAt: now, clickedAt: null }, false, now)).toBe(false)
    expect(stillShows(S({ hideMode: 'MANDATORY', formId: 'f' }), { views: 9, closedAt: now, clickedAt: null }, false, now)).toBe(true)
    expect(stillShows(S({ hideMode: 'MANDATORY', formId: 'f' }), null, true, now)).toBe(false)
    expect(stillShows(S({ hideMode: 'NEVER' }), { views: 99, closedAt: now, clickedAt: null }, false, now)).toBe(true)
    expect(stillShows(S({ hideMode: 'AT_TIME', endsAt: new Date('2026-11-30T00:00:00Z') }), null, false, now)).toBe(false)
    expect(stillShows(S({ hideMode: 'AFTER_VIEWS', maxViews: 3 }), { views: 3, closedAt: null, clickedAt: null }, false, now)).toBe(false)
    expect(stillShows(S({ startsAt: new Date('2026-12-05T00:00:00Z') }), null, false, now)).toBe(false)
  })
  it('editor checks: mandatory needs a form and only families; the website strip needs «anyone»', () => {
    const base = { titleAr: 'x', hideMode: 'CLICK' as const, audience: { roles: ['PARENT' as const] }, placements: ['CARD' as const] }
    expect(checkSpotlight(base)).toEqual([])
    expect(checkSpotlight({ ...base, hideMode: 'MANDATORY' }).join()).toContain('form')
    expect(checkSpotlight({ ...base, placements: ['SITE_BAR'] }).join()).toContain('anyone')
    expect(checkSpotlight({ ...base, buttonHref: 'javascript:alert(1)' }).join()).toContain('/')
    expect(ageOn(new Date('2016-12-02T00:00:00Z'), now)).toBe(9)
  })
})
