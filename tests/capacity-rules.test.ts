import { describe, expect, it } from 'vitest'
import { bookedHours, openHours, peakAtOnce, placeUse, seatRow, seatTotals } from '@/lib/capacity/rules'

const WH = { days: [6, 0, 1, 2, 3, 4], from: 10, to: 20 }

describe('rooms', () => {
  it('open hours = rooms × working hours on working days only (Friday off)', () => {
    expect(openHours([2, 2, 2, 2, 2, 2, 2], WH)).toEqual([20, 20, 20, 20, 20, 0, 20])
  })
  it('booked hours and the busiest moment', () => {
    const s = [{ dayOfWeek: 0, time: '10:00', minutes: 90 }, { dayOfWeek: 0, time: '11:00', minutes: 90 }, { dayOfWeek: 0, time: '16:00', minutes: 60 }]
    expect(bookedHours(s)[0]).toBe(4)
    expect(peakAtOnce(s)[0]).toBe(2)
  })
  it('a day is full when the busiest hour uses every room; under 30% is quiet', () => {
    const s = [{ dayOfWeek: 0, time: '10:00', minutes: 90 }, { dayOfWeek: 0, time: '10:30', minutes: 90 }]
    const u = placeUse([2, 2, 2, 2, 2, 2, 2], s, WH)
    expect(u.fullDays).toEqual([0])
    expect(u.quietDays).toEqual([1, 2, 3, 4, 6])
    expect(u.usePct).toBe(3)
  })
})

describe('seats', () => {
  it('the limit wins over the room; empty seats × price = income still possible', () => {
    expect(seatRow({ groupId: 'g', maxStudents: 10, smallestRoom: 20, students: 7, price: 500 })).toMatchObject({ seats: 10, empty: 3, fillPct: 70, missed: 1500 })
    expect(seatRow({ groupId: 'g', maxStudents: null, smallestRoom: 8, students: 9, price: 500 })).toMatchObject({ seats: 8, empty: 0, fillPct: 100, missed: 0 })
    expect(seatRow({ groupId: 'g', maxStudents: null, smallestRoom: null, students: 4, price: 500 })).toMatchObject({ seats: null, missed: null })
  })
  it('totals skip groups with no limit', () => {
    const t = seatTotals([seatRow({ groupId: 'a', maxStudents: 10, smallestRoom: null, students: 5, price: 100 }), seatRow({ groupId: 'b', maxStudents: null, smallestRoom: null, students: 3, price: 100 })])
    expect(t).toMatchObject({ groups: 2, unknown: 1, seats: 10, filled: 5, fillPct: 50, missed: 500 })
  })
})
