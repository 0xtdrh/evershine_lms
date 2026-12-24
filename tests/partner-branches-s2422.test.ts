import { describe, expect, it } from 'vitest'
import { screensFor } from '@/lib/partner-portal/rules'
import { branchOnly, placeOrAllWhere, placeWhere } from '@/lib/partner-portal/branches'

describe('S2422 a partner with branches (owner 24/12)', () => {
  it('a branch person gets only the screens that know about branches', () => {
    const all = screensFor(['HOSTING', 'REFERRAL', 'SPONSOR'], 'MANAGER', { money: true, collect: true, events: true, addons: true })
    const br = screensFor(['HOSTING', 'REFERRAL', 'SPONSOR'], 'MANAGER', { money: true, collect: true, events: true, addons: true, branch: true })
    expect(all).toEqual(expect.arrayContaining(['people', 'referral', 'seats', 'collect', 'events', 'register']))
    expect(br).toEqual(['home', 'groups', 'today', 'requests', 'extras', 'money', 'reports', 'start'])
  })
  it('the where fragments: nothing for everyone, the branch for a branch person (partner-wide rows let through only where asked)', () => {
    expect(branchOnly({ places: null })).toBeNull()
    expect(branchOnly({ places: [] })).toBeNull()
    expect(placeWhere({})).toEqual({})
    expect(placeWhere({ places: ['a'] })).toEqual({ campusId: { in: ['a'] } })
    expect(placeOrAllWhere({ places: ['a'] })).toEqual({ OR: [{ campusId: { in: ['a'] } }, { campusId: null }] })
  })
})
