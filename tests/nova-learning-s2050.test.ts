import { describe, expect, it } from 'vitest'
import { LEARNING_SOURCE, PASS_PCT, learningRef, passedWork, award, layer } from '@/lib/nova/rules'

describe('S2050 Nova points from learning work', () => {
  it('a grade counts from half the full mark', () => {
    expect(PASS_PCT).toBe(50)
    expect(passedWork(5, 10)).toBe(true)
    expect(passedWork(4.9, 10)).toBe(false)
    expect(passedWork(null, 10)).toBe(false)
    expect(passedWork(3, 0)).toBe(false)
    expect(passedWork(3, null)).toBe(false)
  })
  it('each kind goes to its own source', () => {
    expect(LEARNING_SOURCE).toEqual({ HW: 'HOMEWORK_SUBMIT', HWG: 'HOMEWORK_GRADE', QZ: 'QUIZ', LS: 'LESSON_DONE', VD: 'VIDEO', EV: 'EVENT' })
  })
  it('one key per piece of work (hand-in and grade do not clash), never longer than the column', () => {
    expect(learningRef('HW', 'b', 'g', 's')).toBe('HW:b:g:s')
    expect(learningRef('HWG', 'b', 'g', 's')).not.toBe(learningRef('HW', 'b', 'g', 's'))
    expect(learningRef('EV', 'x'.repeat(300)).length).toBe(191)
  })
  it('the day caps still apply (5 lesson items a day, then nothing)', () => {
    const s = layer({})
    expect(award(s, 'LESSON_DONE', { day: '2026-12-23', xpToday: 25, xpThisWeek: 25, coinsToday: 0 }).xp).toBe(5)
    expect(award(s, 'LESSON_DONE', { day: '2026-12-23', xpToday: 30, xpThisWeek: 30, coinsToday: 0 }).xp).toBe(0)
  })
})
