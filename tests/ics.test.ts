import { describe, it, expect } from 'vitest'
import { buildIcs, calendarToken, readCalendarToken } from '@/lib/calendar/ics'

describe('ICS feed', () => {
  const ics = buildIcs('حصص كريم', [
    { uid: 'g1-2026-12-24', date: '2026-12-24', time: '16:00', minutes: 90, title: 'روبوتكس — حصة 3 من 4', location: 'Hurghada, Egypt' },
    { uid: 'g1-2026-12-31', date: '2026-12-31', time: '16:00', minutes: 90, title: 'روبوتكس', cancelled: true },
  ], new Date('2026-12-22T00:00:00Z'))
  it('is a calendar with two events in UTC (Cairo winter = UTC+2)', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(2)
    expect(ics).toContain('DTSTART:20261224T140000Z')
    expect(ics).toContain('DTEND:20261224T153000Z')
  })
  it('a cancelled session says so and has no reminder', () => {
    expect(ics).toContain('STATUS:CANCELLED')
    expect(ics.match(/BEGIN:VALARM/g)?.length).toBe(1)
  })
  it('commas are escaped and no line is longer than 75 bytes', () => {
    expect(ics).toContain('LOCATION:Hurghada\\, Egypt')
    for (const l of ics.split('\r\n')) expect(Buffer.byteLength(l, 'utf8')).toBeLessThanOrEqual(75)
  })
  it('the private link: right one opens, a changed one is refused', () => {
    const t = calendarToken('guard123', 's3cret')
    expect(readCalendarToken(t, 's3cret')).toBe('guard123')
    expect(readCalendarToken(`${t}.ics`, 's3cret')).toBe('guard123')
    expect(readCalendarToken(t.replace('guard123', 'guard124'), 's3cret')).toBeNull()
    expect(readCalendarToken(t, 'other')).toBeNull()
  })
})
