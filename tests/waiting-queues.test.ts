import { describe, expect, it } from 'vitest'
import { byWork, mergeWaiting, neededFor, parseQueueKey, queueKey, queueState, stillOpen, joinWith, type JoinSide } from '@/lib/waiting/queues-rules'

const q = (waiting: number, free: number | null, needed = 5, levelId: string | null = 'l') => queueState({ levelId, waiting, needed, free })

describe('what a queue needs (docs/design-waiting-list.md, batch 2)', () => {
  it('WQ01 / WQ02: the fifth child makes it enough, four do not', () => {
    expect(q(5, 0)).toBe('READY')
    expect(q(4, 0)).toBe('FILLING')
  })
  it('free seats go first: a new group only when enough are left after them', () => {
    expect(q(5, 2)).toBe('SEATS')
    expect(q(7, 2)).toBe('READY')
    expect(q(9, null)).toBe('SEATS') // a group with no limit takes everybody
    expect(q(0, 3)).toBe('FILLING') // everybody has an offer already
  })
  it('no level = the level first', () => expect(q(8, 0, 5, null)).toBe('LEVEL'))
  it('the number: level > group policy > general', () => {
    const s = mergeWaiting({ defaultNeeded: 6 }, { needed: { a: 3 } })
    expect([neededFor(s, 'a', 4), neededFor(s, 'b', 4), neededFor(s, 'b', null), neededFor(s, null, null)]).toEqual([3, 4, 6, 6])
  })
  it('settings: broken numbers fall back, null clears a level', () => {
    expect(mergeWaiting({ defaultNeeded: 0, needed: { a: 99, b: 4 } }, { needed: { b: null } })).toEqual({ defaultNeeded: 5, needed: {}, city: 'hurghada', callDays: 30 })
    expect(mergeWaiting(null)).toEqual({ defaultNeeded: 5, needed: {}, city: 'hurghada', callDays: 30 })
    expect([mergeWaiting({ city: 'cairo' }).city, mergeWaiting({ city: 'nowhere' }).city, mergeWaiting({ city: 'cairo' }, { city: 'luxor' }).city]).toEqual(['cairo', 'hurghada', 'luxor'])
  })
  it('order: work first, then the longest line', () => {
    const c = (state: 'READY' | 'SEATS' | 'FILLING', waiting: number, longest = 1) => ({ state, waiting, longest })
    expect([c('FILLING', 9), c('SEATS', 1), c('READY', 5), c('READY', 8)].sort(byWork).map((x) => `${x.state}${x.waiting}`)).toEqual(['READY8', 'READY5', 'SEATS1', 'FILLING9'])
  })
  it('a group takes new children in its first month, up to two weeks after the start', () => {
    const now = new Date('2026-12-14T10:00:00Z')
    const open = (cycle: number, start: string | null) => stillOpen({ cycle, startDate: start ? new Date(start) : null }, now)
    expect([open(1, null), open(1, '2026-12-05'), open(1, '2026-11-20'), open(2, null)]).toEqual([true, true, false, false])
  })
  it('the address of a queue', () => {
    expect(parseQueueKey(queueKey('c1', 's1', null))).toEqual({ campusId: 'c1', subjectId: 's1', levelId: null })
    expect(parseQueueKey('c1.s1')).toBeNull()
    expect(parseQueueKey("c1.s1.' OR 1")).toBeNull()
  })
})

describe('two short queues in one city (owner 14/12: only the same city)', () => {
  const side = (campusId: string, waiting: number, o: Partial<JoinSide> = {}): JoinSide => ({ key: `${campusId}.s.l`, campusId, levelId: 'l', waiting, needed: 6, state: 'FILLING', own: true, city: 'hurghada', ...o })
  const a = side('a', 3), b = side('b', 3)
  it('WQ49: 3 + 3 in one city = told once', () => expect([joinWith(a, [a, b])?.campusId, joinWith(b, [a, b])]).toEqual(['b', null]))
  it('WQ50: another city, a partner, another level, or still not enough → nothing', () => {
    for (const x of [side('b', 3, { city: 'cairo' }), side('b', 3, { own: false }), side('b', 3, { levelId: 'l2' }), side('b', 2)]) expect(joinWith(a, [a, x])).toBeNull()
  })
  it('a queue that can open alone, or has free seats, is left alone', () => {
    expect(joinWith(side('a', 6, { state: 'READY' }), [b])).toBeNull()
    expect(joinWith(a, [a, side('b', 2, { state: 'SEATS' }), side('c', 3, { state: 'READY' })])).toBeNull()
  })
  it('the longer queue keeps the group; the shortest that is enough joins it', () => expect(joinWith(side('a', 4), [side('b', 3), side('c', 2)])?.campusId).toBe('c'))
})
