import { describe, expect, it } from 'vitest'
import { challengeOpen, displayName, inScopes, linkAllowed, mayPostTo, mergeCommunitySettings, needsReview, parseScope, repliesAllowed, scopeKey, scopesOf, textProblems } from '@/lib/community/rules'

describe('S144 community — who belongs where', () => {
  it('a child is in the company, his place and the tracks he learns in (no repeats)', () => {
    expect(scopesOf({ campusId: 'c1', trackIds: ['t1', 't1', 't2'] }).map(scopeKey)).toEqual(['COMPANY', 'PLACE:c1', 'TRACK:t1', 'TRACK:t2'])
    expect(scopesOf({ campusId: null, trackIds: [] }).map(scopeKey)).toEqual(['COMPANY'])
  })
  it('scope keys round-trip; anything else is refused', () => {
    expect(parseScope('TRACK:abc_1')).toEqual({ type: 'TRACK', id: 'abc_1' })
    expect(parseScope('COMPANY')).toEqual({ type: 'COMPANY', id: null })
    expect(parseScope('GROUP:x')).toBeNull()
    expect(parseScope("PLACE:x' OR 1=1")).toBeNull()
  })
  it('a «no marketing» child never posts to the whole company; nobody posts outside his communities', () => {
    const scopes = scopesOf({ campusId: 'c1', trackIds: ['t1'] })
    expect(mayPostTo({ noMarketing: true, scopes }, { type: 'COMPANY', id: null })).toBe(false)
    expect(mayPostTo({ noMarketing: true, scopes }, { type: 'TRACK', id: 't1' })).toBe(true)
    expect(mayPostTo({ noMarketing: false, scopes }, { type: 'PLACE', id: 'c2' })).toBe(false)
    expect(inScopes(scopes, { type: 'PLACE', id: 'c1' })).toBe(true)
  })
})

describe('S144 community — safety', () => {
  it('first name + first letter only', () => {
    expect(displayName('Yassin Ahmed', 'mohamed')).toBe('Yassin M.')
    expect(displayName('ليلى', 'حسن')).toBe('ليلى ح.')
    expect(displayName('Omar', '')).toBe('Omar')
  })
  it('no phone numbers (also Arabic digits), e-mails, @accounts or links in what a child writes', () => {
    expect(textProblems('call me 0101 234 5678')).toEqual(['PHONE'])
    expect(textProblems('كلمني ٠١٠١٢٣٤٥٦٧٨')).toEqual(['PHONE'])
    expect(textProblems('mail kid@gmail.com')).toEqual(['EMAIL'])
    expect(textProblems('follow @cool.kid on insta')).toEqual(['ACCOUNT'])
    expect(textProblems('see www.example.com')).toEqual(['LINK'])
    expect(textProblems('my game has 3 levels and 120 points')).toEqual([])
  })
  it('project links only from known project sites', () => {
    expect(linkAllowed('https://scratch.mit.edu/projects/123')).toBe(true)
    expect(linkAllowed('https://www.tinkercad.com/things/abc')).toBe(true)
    expect(linkAllowed('https://evil.com/scratch.mit.edu')).toBe(false)
    expect(linkAllowed('https://scratch.mit.edu.evil.com/x')).toBe(false)
    expect(linkAllowed('javascript:alert(1)')).toBe(false)
    expect(linkAllowed('not a link')).toBe(false)
  })
  it('everything a child writes waits for the instructor; replies follow the setting; staff never wait', () => {
    const s = mergeCommunitySettings({})
    expect(needsReview('POST', false, s)).toBe(true)
    expect(needsReview('REPLY', false, s)).toBe(true)
    expect(needsReview('REPLY', false, { ...s, repliesNeedApproval: false })).toBe(false)
    expect(needsReview('POST', false, { ...s, repliesNeedApproval: false })).toBe(true)
    expect(needsReview('REPLY', true, s)).toBe(false)
  })
  it('written replies only under questions (owner: instructor or a classmate answers)', () => {
    expect(repliesAllowed('QUESTION')).toBe(true)
    expect(repliesAllowed('PROJECT') || repliesAllowed('ENTRY')).toBe(false)
  })
  it('settings: on by default, limits kept sane', () => {
    expect(mergeCommunitySettings(null)).toEqual({ enabled: true, repliesNeedApproval: true, postsPerDay: 5, repliesPerDay: 20 })
    expect(mergeCommunitySettings({ postsPerDay: 0, repliesPerDay: 9999, enabled: false })).toMatchObject({ enabled: false, postsPerDay: 5, repliesPerDay: 200 })
  })
  it('a challenge takes entries only while open and between its dates', () => {
    const c = { status: 'OPEN', startsAt: new Date('2026-12-01'), endsAt: new Date('2026-12-31') }
    expect(challengeOpen(c, new Date('2026-12-10'))).toBe(true)
    expect(challengeOpen(c, new Date('2027-01-02'))).toBe(false)
    expect(challengeOpen({ ...c, status: 'JUDGING' }, new Date('2026-12-10'))).toBe(false)
  })
})
