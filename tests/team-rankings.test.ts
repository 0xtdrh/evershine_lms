import { describe, expect, it } from 'vitest'
import { best, lastFinishedMonth, ownView, percentile, rankTeam, type Metric } from '@/lib/team/rules'

const M: Metric[] = [
  { key: 'att', dir: 'HIGH', en: 'Attendance', ar: 'الحضور' },
  { key: 'hours', dir: 'LOW', en: 'Hours to grade', ar: 'ساعات التصحيح' },
  { key: 'rating', dir: 'HIGH', en: 'Rating', ar: 'التقييم' },
]

describe('owner 4/12 — team rankings (S300–S303)', () => {
  it('percentile: best 100, worst 0, ties share, one peer = 100', () => {
    expect(percentile([90, 80, 70], 90, 'HIGH')).toBe(100)
    expect(percentile([90, 80, 70], 70, 'HIGH')).toBe(0)
    expect(percentile([10, 20, 30], 10, 'LOW')).toBe(100)
    expect(percentile([90, 90, 70], 90, 'HIGH')).toBe(100)
    expect(percentile([50], 50, 'HIGH')).toBe(100)
  })
  it('overall = average of the places; too few numbers = not ranked; a missing number is not zero', () => {
    const r = rankTeam([
      { id: 'a', name: 'A', values: { att: 95, hours: 5, rating: 4.8 } },
      { id: 'b', name: 'B', values: { att: 80, hours: 30, rating: 4.1 } },
      { id: 'c', name: 'C', values: { att: 90, hours: null, rating: null } },
      { id: 'd', name: 'D', values: { att: 85, rating: 4.5 } },
    ], M)
    expect(r.map((x) => [x.id, x.place])).toEqual([['a', 1], ['d', 2], ['b', 3], ['c', null]])
    expect(r.find((x) => x.id === 'c')!.score).toBeNull()
    expect(best(r)!.id).toBe('a')
  })
  it('ties share a place', () => {
    const r = rankTeam([{ id: 'a', name: 'A', values: { att: 90, rating: 4 } }, { id: 'b', name: 'B', values: { att: 90, rating: 4 } }, { id: 'c', name: 'C', values: { att: 50, rating: 2 } }], M)
    expect(r.map((x) => x.place)).toEqual([1, 1, 3])
  })
  it('own view: only my row and how many were ranked', () => {
    const r = rankTeam([{ id: 'a', name: 'A', values: { att: 90, rating: 4 } }, { id: 'b', name: 'B', values: { att: 80, rating: 3 } }], M)
    expect(ownView(r, 'b')).toMatchObject({ me: { id: 'b', place: 2 }, of: 2 })
    expect(ownView(r, 'zz').me).toBeNull()
  })
  it('last finished month', () => {
    expect(lastFinishedMonth('2026-12-05')).toBe('2026-11')
    expect(lastFinishedMonth('2027-01-02')).toBe('2026-12')
  })
})
