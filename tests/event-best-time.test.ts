import { describe, expect, it } from 'vitest'
import { advise, bandOf } from '@/lib/events/best-time'

// 2027-01-01 is a Friday (5), 2027-01-02 a Saturday (6)
const ev = (date: string, start: string, children: number, price: number, seats: number | null = 10) => ({ date, start, seats, children, price })

describe('S1407: the best time and price from our own events', () => {
  it('says nothing with fewer than 3 finished events', () => { expect(advise([ev('2027-01-01', '10:00', 5, 100), ev('2027-01-02', '10:00', 5, 100)])).toBeNull() })
  it('finds the day and the time that filled best, and the dearest price that still filled', () => {
    const a = advise([ev('2027-01-01', '10:00', 10, 150), ev('2027-01-08', '11:00', 9, 120), ev('2027-01-02', '17:00', 4, 100), ev('2027-01-09', '18:00', 3, 200)])!
    expect(a.day).toEqual({ weekday: 5, fill: 0.95 })
    expect(a.band).toEqual({ key: 'MORNING', fill: 0.95 })
    expect(a.price).toEqual({ amount: 150, fill: 1 })
    expect(a.avgChildren).toBe(7)
  })
  it('a group seen once is not «best»', () => { expect(advise([ev('2027-01-01', '10:00', 10, 0), ev('2027-01-02', '10:00', 2, 0), ev('2027-01-03', '10:00', 5, 0)])!.day).toBeNull() })
  it('times fall in three parts of the day', () => { expect(['09:00', '13:00', '17:00'].map(bandOf)).toEqual(['MORNING', 'AFTERNOON', 'EVENING']) })
})
