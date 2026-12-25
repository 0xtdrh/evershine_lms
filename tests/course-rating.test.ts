import { describe, expect, it } from 'vitest'
import { average, canAsk, isPublic, publicTextProblem, stageDue } from '@/lib/course-rating/rules'

describe('course ratings (S2772)', () => {
  it('a group is asked half-way only, once', () => {
    const g = (done: number, rated: ('HALF' | 'END')[] = []) => stageDue({ recorded: false, done, total: 8, rated })
    expect([g(0), g(3), g(4), g(7), g(8), g(5, ['HALF'])]).toEqual([null, null, 'HALF', 'HALF', null, null])
  })
  it('a recorded course: half-way and at the end', () => {
    const g = (done: number, rated: ('HALF' | 'END')[] = []) => stageDue({ recorded: true, done, total: 10, rated })
    expect([g(4), g(5), g(10), g(10, ['HALF']), g(10, ['END']), g(6, ['END'])]).toEqual([null, 'HALF', 'END', 'END', null, null])
    expect(stageDue({ recorded: true, done: 1, total: 1, rated: [] })).toBeNull()
  })
  it('only good words are asked for, and shown only when both sides agree', () => {
    expect(canAsk({ stars: 5, comment: 'ابني اتعلم كتير', publicState: null })).toBe(true)
    expect(canAsk({ stars: 3, comment: 'ابني اتعلم كتير', publicState: null })).toBe(false)
    expect(canAsk({ stars: 5, comment: '', publicState: null })).toBe(false)
    expect(isPublic({ publicState: 'SHOWN', familyOk: null })).toBe(false)
    expect(isPublic({ publicState: 'SHOWN', familyOk: true })).toBe(true)
  })
  it('no name in the public words', () => {
    expect(publicTextProblem('كريم اتعلم البرمجة', ['كريم'])).toBe('NAME')
    expect(publicTextProblem('المدرب كريمة في الشرح', ['كريم'])).toBeNull()
    expect(publicTextProblem('كلموني 01012345678', [])).toBe('CONTACT')
  })
  it('average', () => { expect(average([5, 4, 4])).toBe(4.3); expect(average([])).toBeNull() })
})
