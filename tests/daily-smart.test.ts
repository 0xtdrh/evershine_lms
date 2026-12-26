import { describe, expect, it } from 'vitest'
import { elo, leitner, pickSmart, playDay, monthNumbers, levelOfRating, gameStart } from '@/lib/daily/smart'
import { cleanSettings } from '@/lib/daily/rules'

describe('N2 smart difficulty', () => {
  it('Elo: right on a hard game moves up more than on an easy one; the game moves the other way', () => {
    const hard = elo(1000, 1300, true), easy = elo(1000, 700, true)
    expect(hard.child - 1000).toBeGreaterThan(easy.child - 1000)
    expect(hard.game).toBeLessThan(1300)
    expect(elo(1000, 1000, false).child).toBeLessThan(1000)
  })
  it('Leitner: right = next box with a longer gap, wrong = box 1 tomorrow', () => {
    expect(leitner(1, true, '2026-12-20')).toEqual({ box: 2, dueDay: '2026-12-22' })
    expect(leitner(4, false, '2026-12-20')).toEqual({ box: 1, dueDay: '2026-12-21' })
    expect(leitner(5, true, '2026-12-20').box).toBe(5)
  })
  it('picks the game nearest the child level; a due weak skill comes first in the extras', () => {
    const s = cleanSettings({ skillOrder: ['SEQUENCE'], extraGames: 1 })
    const games = [
      { id: 'easy', skill: 'SEQUENCE', ageMin: 5, ageMax: 14, rating: gameStart(1) },
      { id: 'mid', skill: 'SEQUENCE', ageMin: 5, ageMax: 14, rating: gameStart(3) },
      { id: 'hard', skill: 'SEQUENCE', ageMin: 5, ageMax: 14, rating: gameStart(5) },
      { id: 'mem', skill: 'MEMORY', ageMin: 5, ageMax: 14, rating: 1000 },
      { id: 'log', skill: 'LOGIC', ageMin: 5, ageMax: 14, rating: 1000 },
    ]
    const low = pickSmart(games, 8, '2026-12-20', 'c1', s, [{ skill: 'SEQUENCE', rating: 700, box: 1, dueDay: '2026-12-25' }])
    expect(low.today).toBe('easy')
    const high = pickSmart(games, 8, '2026-12-20', 'c1', s, [{ skill: 'SEQUENCE', rating: 1300, box: 3, dueDay: '2026-12-25' }, { skill: 'MEMORY', rating: 800, box: 1, dueDay: '2026-12-19' }])
    expect(high.today).toBe('hard')
    expect(high.extras).toEqual(['mem'])
    expect(pickSmart(games, 3, '2026-12-20', 'c1', s, []).today).toBeNull()
  })
  it('play days: empty = every day; Friday off', () => {
    expect(playDay('2026-12-25', [])).toBe(true)
    expect(playDay('2026-12-25', [0, 1, 2, 3, 4, 6])).toBe(false) // a Friday
    expect(playDay('2026-12-26', [0, 1, 2, 3, 4, 6])).toBe(true)
  })
  it('month numbers: days, right %, two weakest skills to work on', () => {
    const m = monthNumbers([{ day: 'a', skill: 'LOGIC', correct: true }, { day: 'a', skill: 'MEMORY', correct: false }, { day: 'b', skill: 'LOGIC', correct: true }],
      [{ skill: 'LOGIC', rating: 1200, plays: 2 }, { skill: 'MEMORY', rating: 900, plays: 1 }, { skill: 'DEBUG', rating: 1000, plays: 3 }])
    expect(m.days).toBe(2); expect(m.pct).toBe(67)
    expect(m.focus).toEqual(['MEMORY', 'DEBUG']); expect(m.best[0]).toBe('LOGIC')
    expect(levelOfRating(1000, 0)).toBe(0)
  })
})

import { streakDays } from '@/lib/daily/rules'
describe('N2 streak with days off', () => {
  it('a Friday with no game does not break the streak', () => {
    // Thu 24, (Fri 25 off), Sat 26 played → 2 days, no grace used
    expect(streakDays(['2026-12-24', '2026-12-26'], '2026-12-26', 0, [0, 1, 2, 3, 4, 6])).toEqual({ days: 2, playedToday: true, graceUsed: 0 })
    expect(streakDays(['2026-12-24', '2026-12-26'], '2026-12-26', 0)).toEqual({ days: 1, playedToday: true, graceUsed: 0 })
  })
})
