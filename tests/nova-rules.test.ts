import { describe, it, expect } from 'vitest'
import { award, badgeWon, layer, layerActive, rankOf, streakOf } from '@/lib/nova/rules'

const base = layer({})
const day = { day: '2026-12-22', xpToday: 0, xpThisWeek: 0, coinsToday: 0 }
describe('G1 nova rules', () => {
  it('ranks, next rank, stars after the last one, legend', () => {
    expect(rankOf(base, 0).rank.key).toBe('PIONEER')
    expect(rankOf(base, 1499)).toMatchObject({ left: 1, next: { key: 'ENGINEER' } })
    expect(rankOf(base, 7000 + 2500)).toMatchObject({ stars: 2, legend: false })
    expect(rankOf(base, 7000 + 10000).legend).toBe(true)
  })
  it('caps and multiplier; never negative; off = nothing', () => {
    expect(award(base, 'HOMEWORK_SUBMIT', { ...day, xpToday: 50 }).xp).toBe(10)
    expect(award(base, 'HOMEWORK_SUBMIT', { ...day, xpToday: 99 }).xp).toBe(0)
    const x2 = layer({}, { multiplier: { factor: 2, from: '2026-12-20', to: '2026-12-25' } })
    expect(award(x2, 'ATTENDANCE', day).xp).toBe(40)
    expect(award(x2, 'ATTENDANCE', { ...day, day: '2026-12-26' }).xp).toBe(20)
    expect(award(layer({}, { off: true }), 'ATTENDANCE', day)).toEqual({ xp: 0, coins: 0 })
    expect(award(base, 'STAR', { ...day, coinsToday: 48 }).coins).toBe(2)
  })
  it('layers: the most specific wins key by key', () => {
    const s = layer({ sources: { ATTENDANCE: { xp: 20 } }, youngUpTo: 7 }, { sources: { ATTENDANCE: { xp: 30 } } }, { youngUpTo: 6 })
    expect(s.sources.ATTENDANCE?.xp).toBe(30)
    expect(s.youngUpTo).toBe(6)
    expect(layerActive({ fromDate: '2026-12-01', toDate: '2026-12-10' }, '2026-12-22')).toBe(false)
  })
  it('streak keeps going over an excused absence; badges', () => {
    expect(streakOf([{ status: 'PRESENT' }, { status: 'EXCUSED' }, { status: 'LATE' }, { status: 'ABSENT' }, { status: 'PRESENT' }])).toBe(2)
    expect(badgeWon({ kind: 'STREAK', target: 10 }, { STREAK: 10 })).toBe(true)
    expect(badgeWon({ kind: 'XP', target: 100 }, {})).toBe(false)
  })
})
