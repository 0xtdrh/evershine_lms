import { describe, expect, it } from 'vitest'
import { monthEarned, monthIndex, seatPart } from '@/lib/teachers/level-share'
import { levelLeft } from '@/lib/family-packages/rules'

describe('S2801: a whole level paid at once, the instructor month by month', () => {
  it('paid in full: every month brings one month', () => expect([0, 1, 2, 3].map((i) => monthEarned(2100, 700, i, 3))).toEqual([700, 700, 700, 0]))
  it('part paid: the first months are filled first', () => expect([0, 1, 2].map((i) => monthEarned(1000, 700, i, 3))).toEqual([700, 300, 0]))
  it('the months not taught were given back: the taught ones stay', () => expect([0, 1].map((i) => monthEarned(777.78, 700, i, 3))).toEqual([700, 77.78]))
  it('nothing collected, or more given back than paid: zero, never less', () => expect([monthEarned(0, 700, 0, 3), monthEarned(-50, 700, 0, 3)]).toEqual([0, 0]))

  const d = (n: number) => new Date(Date.UTC(2027, 0, n))
  const seats = [{ groupId: 'a1', cycle: 1, createdAt: d(1) }, { groupId: 'b2', cycle: 2, createdAt: d(40) }, { groupId: 'a2', cycle: 2, createdAt: d(30) }, { groupId: 'b3', cycle: 3, createdAt: d(60) }]
  it('the month number follows him, a move inside a month is the same month', () => expect(['a1', 'a2', 'b2', 'b3'].map((g) => monthIndex(seats, 'a1', g))).toEqual([0, 1, 1, 2]))
  it('paid from the second month on: the first is not covered', () => expect(['a1', 'a2', 'b3'].map((g) => monthIndex(seats, 'a2', g))).toEqual([-1, 0, 1]))
  it('a group he never sat in is not covered', () => expect(monthIndex(seats, 'a1', 'x')).toBe(-1))
  it('two groups in one month share it by his sessions; none written yet = the one he came to last', () => expect([seatPart(3, 4, false), seatPart(1, 4, true), seatPart(0, 0, true), seatPart(0, 0, false)]).toEqual([0.75, 0.25, 1, 0]))
})

describe('S2801: the whole level is billed for the months left', () => {
  it('from the first month: all of it', () => expect(levelLeft(3510, 3, 3)).toEqual({ price: 3510, months: 3 }))
  it('one month was paid alone: the two left, with the same discount', () => expect(levelLeft(3510, 3, 2)).toEqual({ price: 2340, months: 2 }))
  it('the last month only: one month, never more', () => expect(levelLeft(3510, 3, 1)).toEqual({ price: 1170, months: 1 }))
})
