import { describe, expect, it } from 'vitest'
import { cleanEduSettings, DEFAULT_EDU, monthTrend, studentScore, tierOf, tierSummary } from '@/lib/education/rules'

describe('10-ب education stats — pure rules', () => {
  it('one score from the parts we have; missing parts do not punish', () => {
    expect(studentScore({ attendance: 100, homework: 80, quiz: 70, rating: 90 })).toBe(Math.round((100 * 30 + 80 * 25 + 70 * 25 + 90 * 20) / 100))
    expect(studentScore({ attendance: 90, homework: null, quiz: 70, rating: null })).toBe(Math.round((90 * 30 + 70 * 25) / 55))
    expect(studentScore({ attendance: 90, homework: null, quiz: null, rating: null })).toBeNull()
  })
  it('tiers: excellent ≥ 85, support < 60, low attendance is always support, too little data = new', () => {
    expect(tierOf({ attendance: 95, homework: 90, quiz: 88, rating: 90 }).tier).toBe('EXCELLENT')
    expect(tierOf({ attendance: 85, homework: 70, quiz: 70, rating: 75 }).tier).toBe('NORMAL')
    expect(tierOf({ attendance: 70, homework: 40, quiz: 50, rating: 60 })).toMatchObject({ tier: 'SUPPORT', why: ['HOMEWORK', 'QUIZ'] })
    expect(tierOf({ attendance: 50, homework: 100, quiz: 100, rating: 100 })).toMatchObject({ tier: 'SUPPORT', why: ['ATTENDANCE'] })
    expect(tierOf({ attendance: 40, homework: null, quiz: null, rating: null }).tier).toBe('SUPPORT')
    expect(tierOf({ attendance: 90, homework: null, quiz: null, rating: null }).tier).toBe('NEW')
  })
  it('summary % leaves «new» out; month trend', () => {
    expect(tierSummary([{ tier: 'EXCELLENT' }, { tier: 'NORMAL' }, { tier: 'SUPPORT' }, { tier: 'SUPPORT' }, { tier: 'NEW' }])).toMatchObject({ measured: 4, pctExcellent: 25, pctSupport: 50, NEW: 1 })
    expect(monthTrend([{ ym: '2026-11', score: 70 }, { ym: '2026-10', score: 60 }, { ym: '2026-12', score: null }])).toEqual([
      { ym: '2026-10', score: 60, change: null }, { ym: '2026-11', score: 70, change: 10 }, { ym: '2026-12', score: null, change: null }])
  })
  it('a weight of 0 leaves the part out (owner: the way of counting is a setting)', () => {
    const s = { ...DEFAULT_EDU, weights: { attendance: 50, homework: 50, quiz: 0, rating: 0 } }
    expect(studentScore({ attendance: 100, homework: 60, quiz: 0, rating: 0 }, s)).toBe(80)
    expect(studentScore({ attendance: 100, homework: null, quiz: 90, rating: 90 }, s)).toBeNull()
  })
  it('settings stay sane', () => {
    expect(cleanEduSettings({})).toEqual(DEFAULT_EDU)
    expect(cleanEduSettings({ excellentFrom: 70, supportBelow: 80, weights: { attendance: 0, homework: 0, quiz: 0, rating: 0 } })).toMatchObject({ excellentFrom: 70, supportBelow: 69, weights: DEFAULT_EDU.weights })
  })
})
