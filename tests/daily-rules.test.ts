import { describe, expect, it } from 'vitest'
import { TEMPLATES, cleanSettings, grade, makeRound, pickToday, skillLevel, streakDays, shortest } from '@/lib/daily/rules'

const DATA = {
  ORDER: { steps: [{ ar: 'افتح', en: 'Open' }, { ar: 'اكتب', en: 'Write' }, { ar: 'احفظ', en: 'Save' }, { ar: 'اقفل', en: 'Close' }] },
  PATTERN: { mode: 'SYMBOLS' },
  ODD_ONE: { sets: [{ items: ['2', '4', '7', '8'], odd: '7', why: { ar: '7 فردي', en: '7 is odd' } }] },
  MAZE: {},
  MEMORY: {},
  SORT: { groups: [{ name: { ar: 'حيوانات', en: 'Animals' }, items: ['🐱', '🐶'] }, { name: { ar: 'أكل', en: 'Food' }, items: ['🍎', '🍌'] }] },
  CIPHER: { words: [{ word: 'روبوت', hint: { ar: 'بيتحرك', en: '' } }] },
  BALANCE: {},
  DIFF: {},
  ROBOT: { arena: { cells: { '2,0': 'GOAL' } } },
} as const

describe('Nova Daily rules (N1)', () => {
  it('the same seed makes the same round; a different day makes another copy', () => {
    for (const t of TEMPLATES) {
      for (const d of [1, 3, 5]) {
        const a = makeRound(t, DATA[t], d, 'kid:2026-12-22'), b = makeRound(t, DATA[t], d, 'kid:2026-12-22')
        expect(JSON.stringify(a)).toBe(JSON.stringify(b))
      }
    }
    expect(JSON.stringify(makeRound('MEMORY', {}, 3, 'kid:2026-12-22').round)).not.toBe(JSON.stringify(makeRound('MEMORY', {}, 3, 'kid:2026-12-23').round))
  })
  it('grades right and wrong answers on the server', () => {
    const o = makeRound('ORDER', DATA.ORDER, 2, 's1')
    expect(grade(o.round, o.key, [0, 1, 2, 3]).correct).toBe(true)
    expect(grade(o.round, o.key, [1, 0, 2, 3])).toEqual({ correct: false, score: 2, max: 4 })
    expect(o.key.why?.ar).toBe('الترتيب الصح: افتح ← اكتب ← احفظ ← اقفل') // S2141: the right order after a wrong try
    const p = makeRound('PATTERN', { mode: 'NUMBERS' }, 3, 's2')
    expect(grade(p.round, p.key, p.key.answer).correct).toBe(true)
    if (p.round.template === 'PATTERN') expect(p.round.options).toContain(p.key.answer)
    const x = makeRound('ODD_ONE', DATA.ODD_ONE, 1, 's3')
    expect(grade(x.round, x.key, '7').correct).toBe(true)
    expect(grade(x.round, x.key, '4').correct).toBe(false)
    const m = makeRound('MEMORY', {}, 2, 's4')
    expect(grade(m.round, m.key, m.key.answer).correct).toBe(true)
  })
  it('a maze always has a way; walking it wins, through a wall loses', () => {
    for (let i = 0; i < 20; i++) {
      const z = makeRound('MAZE', {}, 1 + (i % 5), `m${i}`)
      if (z.round.template !== 'MAZE') throw new Error()
      expect(shortest(z.round.size, z.round.walls, z.round.start, z.round.goal)).not.toBeNull()
    }
    const open = { template: 'MAZE' as const, size: 3, walls: [[1, 0]] as [number, number][], start: [0, 0] as [number, number], goal: [2, 2] as [number, number], maxMoves: 6 }
    expect(grade(open, { answer: 4 }, 'DDRR').correct).toBe(true)
    expect(grade(open, { answer: 4 }, 'RRDD').correct).toBe(false)
  })
  it('the game of the day follows the age and never repeats in the extras', () => {
    const games = [{ id: 'a', skill: 'SEQUENCE', ageMin: 5, ageMax: 8 }, { id: 'b', skill: 'MEMORY', ageMin: 5, ageMax: 14 }, { id: 'c', skill: 'PATTERNS', ageMin: 9, ageMax: 14 }]
    const r = pickToday(games, 6, '2026-12-22', 'kid', cleanSettings({}))
    expect(['a', 'b']).toContain(r.today)
    expect(r.extras).not.toContain(r.today)
    expect(r.extras).not.toContain('c')
    expect(pickToday(games, 3, '2026-12-22', 'kid', cleanSettings({})).today).toBeNull()
  })
  it('streak: a grace day a week; two missed days in a row break it', () => {
    expect(streakDays(['2026-12-20', '2026-12-21', '2026-12-22'], '2026-12-22', 1).days).toBe(3)
    expect(streakDays(['2026-12-19', '2026-12-20', '2026-12-22'], '2026-12-22', 1).days).toBe(3)
    expect(streakDays(['2026-12-19', '2026-12-20', '2026-12-22'], '2026-12-22', 0).days).toBe(1)
    expect(streakDays(['2026-12-18', '2026-12-19', '2026-12-22'], '2026-12-22', 1).days).toBe(1)
    expect(streakDays(['2026-12-20', '2026-12-21'], '2026-12-22', 1)).toEqual({ days: 2, playedToday: false, graceUsed: 0 })
  })
  it('skill level 1–4 from the last results', () => {
    expect(skillLevel([]).level).toBe(0)
    expect(skillLevel(Array(10).fill({ correct: true, difficulty: 5 })).level).toBe(4)
    expect(skillLevel(Array(10).fill({ correct: true, difficulty: 3 })).level).toBe(3)
    expect(skillLevel(Array(10).fill({ correct: false, difficulty: 3 })).level).toBe(1)
  })
})
