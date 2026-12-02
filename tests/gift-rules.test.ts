import { describe, expect, it } from 'vitest'
import { giftEndsAt, giftProblem, rewardFor, seatsLeft, type GiftCourse } from '@/lib/recorded/gift'

const C: GiftCourse = { openToAll: true, isActive: true, giftForProspects: true, oneTimePrice: 0, subscriptionPrice: null, openMinAge: 7, openMaxAge: 12, openFrom: null, openUntil: '2026-12-20', giftSeats: 2 }
const now = new Date('2026-12-02T10:00:00Z')

describe('6-7-أ gift course for new families', () => {
  it('open for a child of the right age while seats are left', () => {
    expect(giftProblem(C, 9, 0, now)).toBeNull()
    expect(giftProblem(C, 5, 0, now)).toBe('AGE')
    expect(giftProblem(C, 9, 2, now)).toBe('FULL')
    expect(giftProblem({ ...C, giftForProspects: false }, 9, 0, now)).toBe('OFF')
    expect(giftProblem({ ...C, oneTimePrice: 100 }, 9, 0, now)).toBe('NOT_FREE')
    expect(giftProblem(C, 9, 0, new Date('2026-12-21T00:00:00Z'))).toBe('ENDED')
    expect(giftProblem({ ...C, openFrom: '2026-12-10' }, 9, 0, now)).toBe('NOT_YET')
  })
  it('seats left and the countdown end (midnight Cairo after the last day)', () => {
    expect([seatsLeft(C, 1), seatsLeft({ giftSeats: null }, 50)]).toEqual([1, null])
    expect(giftEndsAt('2026-12-20T00:00:00Z')).toBe('2026-12-20T22:00:00.000Z')
    expect(giftEndsAt(null)).toBeNull()
  })
  it('reward code: N % valid 7 days by default; none when 0', () => {
    expect(rewardFor(10, null, '2026-12-02')).toEqual({ percent: 10, expiresAt: '2026-12-09' })
    expect(rewardFor(150, 3, '2026-12-30')).toEqual({ percent: 100, expiresAt: '2027-01-02' })
    expect(rewardFor(0, 7, '2026-12-02')).toBeNull()
  })
})
