import { describe, expect, it } from 'vitest'
import { dailyMoments, rankMoments, timeline } from '@/lib/profile/journey'

const ranks = [{ from: 0, nameEn: 'Pioneer', nameAr: 'رائد' }, { from: 500, nameEn: 'Explorer', nameAr: 'مستكشف' }, { from: 1500, nameEn: 'Engineer', nameAr: 'مهندس' }]

describe('S2062 fun moments on the journey', () => {
  it('a rank is a moment when the running total passes it (the first rank is not)', () => {
    const m = rankMoments([{ xp: 300, at: '2026-01-02' }, { xp: 250, at: '2026-01-05' }, { xp: 2000, at: '2026-02-01' }], ranks)
    expect(m.map((x) => `${x.at}:${x.ar}`)).toEqual(['2026-01-05:رتبة نوفا: مستكشف', '2026-02-01:رتبة نوفا: مهندس'])
    expect(rankMoments([{ xp: 100, at: '2026-01-01' }], ranks)).toEqual([])
  })
  it('points out of order are summed by date', () => {
    expect(rankMoments([{ xp: 400, at: '2026-03-01' }, { xp: 200, at: '2026-01-01' }], ranks)[0].at).toBe('2026-03-01')
  })
  it('brain gym: the first day, then 10 / 30 / 100 days (numbers keep their digit)', () => {
    expect(dailyMoments([])).toEqual([])
    const days = Array.from({ length: 31 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`)
    const m = dailyMoments([...days, days[0]])
    expect(m.map((x) => x.ar)).toEqual(['أول لعبة في جيم المخ', '10 أيام جيم المخ', '30 يوم جيم المخ'])
    expect(m[1].at.slice(0, 10)).toBe('2026-01-10')
  })
  it('the new kinds pass through the timeline', () => {
    expect(timeline(dailyMoments(['2026-01-01'])).length).toBe(1)
  })
})
