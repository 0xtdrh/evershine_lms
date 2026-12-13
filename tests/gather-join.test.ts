import { describe, expect, it } from 'vitest'
import { answerSchema, canJoin, sameTimes, voteResult, refusedTime } from '@/lib/groups/gather-join-rules'
import { bestSolution } from '@/lib/groups/gathering-rules'

const T = { id: 'T' }, J = { id: 'J' }
const a = (studentId: string, picks: string[], wish?: string) => ({ studentId, picks, wish })

describe('the families choose the time', () => {
  it('the time that suits the most wins, and the rest go where they asked', () => {
    const r = voteResult([T, J], ['1', '2', '3', '4'], [a('1', ['J']), a('2', ['T', 'J']), a('3', ['T']), a('4', ['J'])])
    expect(r.chosen).toBe('J')
    expect(r.counts).toEqual({ T: 2, J: 3 })
    expect(r.out).toEqual([{ studentId: '3', wish: 'WAIT' }]) // ticked another time: waiting list + a call
  })
  it('a tie keeps the time of the group that exists already', () => {
    expect(voteResult([T, J], ['1', '2'], [a('1', ['T']), a('2', ['J'])]).chosen).toBe('T')
  })
  it('no answer = every time suits', () => {
    const r = voteResult([T, J], ['1', '2', '3'], [a('1', ['J'])])
    expect(r.chosen).toBe('J')
    expect(r.fits).toEqual(['1', '2', '3'])
  })
  it('«none suits» keeps what the family asked for', () => {
    const r = voteResult([T], ['1', '2', '3'], [a('1', [], 'STOP'), a('2', [], 'OTHER'), a('3', ['T'])])
    expect(r.out).toEqual([{ studentId: '1', wish: 'STOP' }, { studentId: '2', wish: 'OTHER' }])
  })
  it('an answer is times OR another choice, never both or nothing', () => {
    const base = { gatheringId: 'gathering1', studentId: 'student1' }
    expect(answerSchema.safeParse({ ...base, picks: ['T'] }).success).toBe(true)
    expect(answerSchema.safeParse({ ...base, wish: 'WAIT' }).success).toBe(true)
    expect(answerSchema.safeParse(base).success).toBe(false)
    expect(answerSchema.safeParse({ ...base, picks: ['T'], wish: 'STOP' }).success).toBe(false)
    expect(answerSchema.safeParse({ ...base, wish: 'OTHER' }).success).toBe(false)
  })
})

describe('which group can be waited for', () => {
  const g = { seats: 2, expected: 3, max: 8, ready: '2026-12-20', lastDay: '2026-12-27' }
  it('room for everyone and a month that ends inside the longest wait', () => {
    expect(canJoin(g)).toBe(true)
    expect(canJoin({ ...g, max: 4 })).toBe(false)
    expect(canJoin({ ...g, max: 5 })).toBe(true)
    expect(canJoin({ ...g, ready: '2026-12-28' })).toBe(false)
    expect(canJoin({ ...g, ready: null })).toBe(true) // it waits too
    expect(canJoin({ ...g, expected: 0 })).toBe(false)
  })
  it('the same days and hours in any order are the same time', () => {
    expect(sameTimes([{ dayOfWeek: 1, time: '10:00' }, { dayOfWeek: 3, time: '10:00' }], [{ dayOfWeek: 3, time: '10:00' }, { dayOfWeek: 1, time: '10:00' }])).toBe(true)
    expect(sameTimes([{ dayOfWeek: 1, time: '10:00' }], [{ dayOfWeek: 1, time: '11:00' }])).toBe(false)
  })
  it('is suggested after «join now» and before calling former students', () => {
    const i = { missing: 2, openOffers: 0, waiting: 0, canJoin: 0, canGather: 1, former: 3, due: false, startAllowed: true }
    expect(bestSolution(i)).toBe('GATHER')
    expect(bestSolution({ ...i, canJoin: 1 })).toBe('JOIN')
    expect(bestSolution({ ...i, waiting: 2 })).toBe('FILL')
    expect(bestSolution({ ...i, canGather: 0 })).toBe('CALL')
  })
})

describe('who said no to the time is not offered the same seat again (re-test 13/12)', () => {
  const options = [{ id: 'T' as const, slots: [{ dayOfWeek: 2, time: '12:00' }] }, { id: 'J' as const, slots: [{ dayOfWeek: 1, time: '10:00' }] }]
  const answers = [{ studentId: 'yes', picks: ['J'] }, { studentId: 'other', picks: ['T'] }, { studentId: 'none', picks: [], wish: 'WAIT' }]
  it('only for the time they refused', () => {
    expect(refusedTime([{ options, answers }], [{ dayOfWeek: 1, time: '10:00' }])).toEqual(['other', 'none'])
    expect(refusedTime([{ options, answers }], [{ dayOfWeek: 2, time: '12:00' }])).toEqual(['yes', 'none'])
    expect(refusedTime([{ options, answers }], [{ dayOfWeek: 5, time: '12:00' }])).toEqual([])
  })
})
