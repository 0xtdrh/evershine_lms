import { describe, expect, it } from 'vitest'
import { hintFrom, solvePath, walk } from '@/lib/daily/solver'
import { makeRound, shortest, grade } from '@/lib/daily/rules'

describe('N4 maze solver', () => {
  it('finds the shortest way, same length as the server\'s measure, and it is graded right', () => {
    for (let i = 0; i < 20; i++) {
      const { round, key } = makeRound('MAZE', { walls: 0.3 }, 3, `seed${i}`)
      if (round.template !== 'MAZE') throw new Error('x')
      const p = solvePath(round.size, round.walls, round.start, round.goal)!
      expect(p.length).toBe(shortest(round.size, round.walls, round.start, round.goal))
      expect(grade(round, key, p).correct).toBe(true)
    }
  })
  it('no way → null; the hint starts from where the child is; a wrong walk gives no hint', () => {
    expect(solvePath(3, [[1, 0], [0, 1], [1, 1]], [0, 0], [2, 2])).toBeNull()
    expect(hintFrom(3, [], [0, 0], 'RR', [2, 2])).toBe('D')
    expect(hintFrom(3, [], [0, 0], 'L', [2, 2])).toBeNull()
    expect(walk(3, [[1, 0]], [0, 0], 'R').ok).toBe(false)
  })
})
