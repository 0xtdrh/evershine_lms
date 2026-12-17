import { describe, expect, it } from 'vitest'
import { cardReason, payChoices, seatsLeftText, withReasons, type Card } from '@/lib/register/rules'

const card = (p: Partial<Card>): Card => ({
  key: p.key ?? Math.random().toString(36), slug: 'robots', title: { en: 'Robots', ar: 'روبوت' }, levelId: 'L1', levelName: 'L1', course: 'C', perMonth: true,
  mode: 'BRANCH', groupId: 'g', groupName: 'G', campusId: 'c1', campusName: 'Main', slots: [], startDate: null, nextSession: '2026-12-05', free: 5, full: false, price: 500, ...p,
})

describe('registration د4: «why this one?» + real seat numbers', () => {
  it('one honest reason: sibling > my branch > soonest > from home > any time', () => {
    expect(cardReason(card({ groupId: 'g1' }), { siblingGroupIds: ['g1'], campusId: 'c1', soonest: '2026-12-05' })).toBe('SIBLING')
    expect(cardReason(card({}), { campusId: 'c1', soonest: '2026-12-05' })).toBe('MY_BRANCH')
    expect(cardReason(card({ campusId: 'c2' }), { campusId: 'c1', soonest: '2026-12-05' })).toBe('SOONEST')
    expect(cardReason(card({ campusId: 'c2', nextSession: '2026-12-09' }), { campusId: 'c1', soonest: '2026-12-05' })).toBeNull()
    expect(cardReason(card({ mode: 'ONLINE', nextSession: '2026-12-09' }), { soonest: '2026-12-05' })).toBe('FROM_HOME')
    expect(cardReason(card({ mode: 'RECORDED', groupId: null, free: null, nextSession: null }), {})).toBe('ANY_TIME')
  })

  it('no reason on a full group or a waiting-list card', () => {
    expect(cardReason(card({ full: true, free: 0, groupId: 'g1' }), { siblingGroupIds: ['g1'] })).toBeNull()
    expect(cardReason(card({ waiting: true }), { campusId: 'c1' })).toBeNull()
  })

  it('«soonest» = the earliest start among cards with a seat (a full group does not count)', () => {
    const out = withReasons([card({ key: 'full', full: true, free: 0, nextSession: '2026-12-01', campusId: 'c2' }), card({ key: 'a', nextSession: '2026-12-03', campusId: 'c2' }), card({ key: 'b', nextSession: '2026-12-08', campusId: 'c2' })], {})
    expect(out.map((c) => c.reason)).toEqual([null, 'SOONEST', null])
  })

  it('S431: a seat count only when real and 1–3, in correct Arabic', () => {
    expect(seatsLeftText(null)).toBeNull()
    expect(seatsLeftText(0)).toBeNull()
    expect(seatsLeftText(4)).toBeNull()
    expect(seatsLeftText(1)?.ar).toBe('فاضل مكان واحد')
    expect(seatsLeftText(2)?.ar).toBe('فاضل مكانين')
    expect(seatsLeftText(3)?.ar).toBe('فاضل 3 أماكن')
  })

  it('S432: «pay at the branch» only when every pick is a branch group; the desk always takes it at the branch', () => {
    expect(payChoices('FAMILY', [card({}), card({})])).toEqual(['BRANCH', 'ACCOUNT'])
    expect(payChoices('FAMILY', [card({}), card({ mode: 'ONLINE' })])).toEqual(['ACCOUNT'])
    expect(payChoices('FAMILY', [card({ mode: 'RECORDED' })])).toEqual(['ACCOUNT'])
    expect(payChoices('FAMILY', [])).toEqual(['ACCOUNT'])
    expect(payChoices('STAFF', [card({ mode: 'ONLINE' })])).toEqual(['BRANCH', 'ACCOUNT']) // S1107
  })
})
