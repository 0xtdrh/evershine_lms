import { describe, expect, it } from 'vitest'
import { firstDay, studyBoard, weekStart } from '@/lib/study/rules'

describe('S2795: the study-days board', () => {
  it('a week starts on Saturday', () => {
    expect(weekStart('2026-12-26')).toBe('2026-12-26')
    expect(weekStart('2026-12-25')).toBe('2026-12-19')
    expect(firstDay('2026-12-26', 2)).toBe('2026-12-19')
  })
  it('levels, totals and the days that have not come yet', () => {
    const b = studyBoard(new Map([
      ['2026-12-20', { seconds: 60, session: false }], ['2026-12-21', { seconds: 300, session: false }], ['2026-12-22', { seconds: 0, session: true }],
      ['2026-12-23', { seconds: 2400, session: true }], ['2026-12-27', { seconds: 900, session: false }], ['2026-12-29', { seconds: 900, session: false }],
    ]), '2026-12-27', 2)
    const level = (d: string) => b.cells.find((c) => c.day === d)!.level
    expect(b.cells).toHaveLength(14)
    expect(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-27', '2026-12-29'].map(level)).toEqual([0, 1, 2, 3, 2, 0])
    expect([b.days, b.sessions, b.minutes, b.week]).toEqual([4, 2, 60, 1])
    expect(b.cells.at(-1)!.future).toBe(true)
  })
})
