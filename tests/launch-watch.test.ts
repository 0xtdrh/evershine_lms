import { describe, expect, it } from 'vitest'
import { bucketByHour, cairoHour, hourSlots, launchAlerts, totalsOf } from '@/lib/launch/calc'

const NOW = new Date('2026-12-08T10:20:00Z') // 12:20 Cairo (winter, UTC+2)

describe('S446 launch watch', () => {
  it('makes 24 Cairo hours ending with the current one', () => {
    const s = hourSlots(NOW)
    expect(s).toHaveLength(24)
    expect(s[23].hour).toBe('12')
    expect(s[0].hour).toBe('13')
    expect(cairoHour(new Date('2026-07-01T10:00:00Z'))).toBe('13') // summer time UTC+3
  })

  it('puts events in their hour and adds money', () => {
    const rows = bucketByHour(NOW, {
      bookings: [{ at: new Date('2026-12-08T10:05:00Z') }, { at: new Date('2026-12-07T09:00:00Z') /* outside */ }],
      payments: [{ at: new Date('2026-12-08T09:30:00Z'), amount: 450.5 }, { at: new Date('2026-12-08T09:59:00Z'), amount: 100 }],
      complaints: [{ at: new Date('2026-12-08T10:10:00Z') }],
      errors: [],
    })
    expect(rows[23]).toMatchObject({ hour: '12', bookings: 1, complaints: 1 })
    expect(rows[22]).toMatchObject({ hour: '11', payments: 2, money: 550.5 })
    expect(totalsOf(rows)).toEqual({ bookings: 1, payments: 2, money: 550.5, complaints: 1, errors: 0 })
  })

  it('raises the right alerts', () => {
    const rows = bucketByHour(NOW, { bookings: [], payments: [], complaints: [], errors: [{ at: new Date('2026-12-08T10:00:00Z') }] })
    expect(launchAlerts(rows, { unansweredComplaints: 0, slowScreens: 2 })).toEqual(['ERRORS_NOW', 'SLOW_SCREENS'])
    expect(launchAlerts(bucketByHour(NOW, { bookings: [], payments: [], complaints: [], errors: [] }), { unansweredComplaints: 1, slowScreens: 0 })).toEqual(['COMPLAINTS_WAITING'])
  })
})
