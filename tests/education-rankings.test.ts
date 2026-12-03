import { describe, expect, it } from 'vitest'
import { longestStreak, rank, type RankRow } from '@/lib/education/rankings'

const row = (o: Partial<RankRow> & { studentId: string }): RankRow => ({
  name: o.studentId, campusId: 'c1', campus: 'Branch 1', group: 'G', score: null, before: null, tier: 'NORMAL', tierBefore: 'NORMAL',
  parts: { attendance: null, homework: null, quiz: null, rating: null }, streak: 0, stamps: 0, ...o,
})

describe('owner 4/12 — student rankings (team only)', () => {
  const rows = [
    row({ studentId: 'a', score: 92, before: 90, tier: 'EXCELLENT', tierBefore: 'EXCELLENT', streak: 12, stamps: 3, parts: { attendance: 100, homework: 90, quiz: 85, rating: 95 } }),
    row({ studentId: 'b', score: 70, before: 52, tier: 'NORMAL', tierBefore: 'SUPPORT', streak: 4, parts: { attendance: 80, homework: 70, quiz: 60, rating: 70 } }),
    row({ studentId: 'c', score: 45, before: 60, tier: 'SUPPORT', tierBefore: 'NORMAL', streak: 0, campusId: 'c2', campus: 'Branch 2' }),
    row({ studentId: 'd', score: 66, before: 58, tier: 'NORMAL', tierBefore: 'SUPPORT', campusId: 'c2', campus: 'Branch 2' }),
    row({ studentId: 'e', score: null, tier: 'NEW', tierBefore: 'NEW' }),
  ]
  it('top, lowest, most improved', () => {
    expect(rank(rows, 'TOP').map((r) => [r.studentId, r.place])).toEqual([['a', 1], ['b', 2], ['d', 3], ['c', 4]])
    expect(rank(rows, 'SUPPORT', 2).map((r) => [r.studentId, r.value])).toEqual([['c', 45], ['d', 66]])
    expect(rank(rows, 'IMPROVED').map((r) => [r.studentId, r.value])).toEqual([['b', 18], ['d', 8], ['a', 2]])
  })
  it('came back strong, one part, streak, stamps', () => {
    expect(rank(rows, 'COMEBACK').map((r) => r.studentId)).toEqual(['b', 'd'])
    expect(rank(rows, 'ATTENDANCE').map((r) => r.studentId)).toEqual(['a', 'b'])
    expect(rank(rows, 'STREAK').map((r) => [r.studentId, r.value])).toEqual([['a', 12], ['b', 4]])
    expect(rank(rows, 'STAMPS').map((r) => r.studentId)).toEqual(['a'])
  })
  it('star of the month: the most improved of each branch, at least 5 points', () => {
    expect(rank(rows, 'STAR').map((r) => [r.studentId, r.campusId])).toEqual([['b', 'c1'], ['d', 'c2']])
  })
  it('longest run without an absence', () => {
    expect(longestStreak(['PRESENT', 'LATE', 'ABSENT', 'PRESENT', 'PRESENT', 'PRESENT', 'EXCUSED', 'PRESENT'])).toBe(3)
    expect(longestStreak([])).toBe(0)
  })
})
