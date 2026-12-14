import { describe, expect, it } from 'vitest'
import { familyStepSchema, seatAnswerSchema, shareSeats } from '@/lib/waiting/family-rules'

const seat = (id: string) => ({ id: `w:${id}`, studentId: id })

describe('waiting list: who takes the seats of one group (WQ18, WQ19)', () => {
  it('two brothers, two seats: each keeps his own', () => {
    expect(shareSeats([seat('a'), seat('b')], ['a', 'b'])).toEqual({ take: [{ seat: seat('a'), studentId: 'a' }, { seat: seat('b'), studentId: 'b' }], back: [] })
  })
  it('one seat: the parents give it to the other brother', () => {
    expect(shareSeats([seat('a')], ['b'])).toEqual({ take: [{ seat: seat('a'), studentId: 'b' }], back: [] })
  })
  it('two seats, one child chosen: the other seat goes back', () => {
    expect(shareSeats([seat('a'), seat('b')], ['b'])).toEqual({ take: [{ seat: seat('b'), studentId: 'b' }], back: [seat('a')] })
  })
  it('never more children than seats', () => {
    const r = shareSeats([seat('a')], ['a', 'b', 'c'])
    expect(r.take).toHaveLength(1)
    expect(r.back).toEqual([])
  })
})

describe('waiting list: what a family may send', () => {
  it('times need a day and a time of day', () => {
    const t = (times: unknown) => familyStepSchema.safeParse({ do: 'TIMES', entryId: 'entry-1', times }).success
    expect(t({ days: [6], band: 'EVENING' })).toBe(true)
    expect(t({ days: [], band: 'EVENING' })).toBe(false)
    expect(t({ days: [7], band: 'EVENING' })).toBe(false)
    expect(t({ days: [6], band: 'NIGHT' })).toBe(false)
  })
  it('leaving has one of the family reasons, never one the system writes', () => {
    const l = (reason: string) => familyStepSchema.safeParse({ do: 'LEAVE', entryId: 'entry-1', reason }).success
    expect(l('PRICE')).toBe(true)
    expect(l('STUDENT_LEFT')).toBe(false)
  })
  it('the old answer (take it or leave it) still works', () => {
    expect(seatAnswerSchema.safeParse({ offerId: 'w:entry-1', take: true }).success).toBe(true)
  })
})
