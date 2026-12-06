// Owner 6/12: Egypt summer time (UTC+3, last Friday of April → last Thursday of October) — no fixed «+2» anywhere.
import { describe, it, expect } from 'vitest'
import { cairoOffsetHours, cairoMidnight, cairoMonthStart, cairoNextMidnight, cairoSummerPeriods, cairoToday } from '@/lib/dates/cairo'
import { cairoSqlMonth } from '@/lib/dates/cairo-sql'
import { addWorkingHours } from '@/lib/crm/journey'
import { openMoment } from '@/lib/recorded/drip'

describe('Cairo summer time', () => {
  it('offset: +2 in winter, +3 in summer', () => {
    expect(cairoOffsetHours(new Date('2027-01-15T12:00:00Z'))).toBe(2)
    expect(cairoOffsetHours(new Date('2027-07-15T12:00:00Z'))).toBe(3)
  })
  it('a Cairo day starts at 22:00 UTC in winter and 21:00 UTC in summer', () => {
    expect(cairoMidnight('2027-01-10').toISOString()).toBe('2027-01-09T22:00:00.000Z')
    expect(cairoMidnight('2027-07-10').toISOString()).toBe('2027-07-09T21:00:00.000Z')
    expect(cairoMonthStart('2027-08').toISOString()).toBe('2027-07-31T21:00:00.000Z')
    expect(cairoNextMidnight('2027-07-31').toISOString()).toBe('2027-07-31T21:00:00.000Z')
  })
  it('the switch days (midnight missing in spring, repeated hour in autumn) still start the right day', () => {
    const spring = cairoMidnight('2027-04-30') // last Friday of April 2027
    expect(cairoToday(spring)).toBe('2027-04-30')
    expect(cairoToday(new Date(spring.getTime() - 1))).toBe('2027-04-29')
    const autumn = cairoMidnight('2027-10-29') // the day after the last Thursday of October
    expect(cairoToday(autumn)).toBe('2027-10-29')
    expect(cairoToday(new Date(autumn.getTime() - 1))).toBe('2027-10-28')
  })
  it('summer periods come from the time-zone data', () => {
    const [p] = cairoSummerPeriods(2027, 2027)
    expect(p[0].toISOString()).toBe('2027-04-29T22:00:00.000Z')
    expect(p[1].toISOString()).toBe('2027-10-28T21:00:00.000Z')
  })
  it('SQL month picks +03:00 inside summer time', () => {
    const sql = cairoSqlMonth('p.paymentDate')
    expect(sql).toContain("'+03:00'")
    expect(sql).toContain("p.paymentDate >= '2027-04-29 22:00:00'")
    expect(sql).not.toContain('%C')
  })
  it('working hours and lesson opening follow summer time', () => {
    expect(addWorkingHours(new Date('2027-07-11T07:00:00Z'), 1).toISOString()).toBe('2027-07-11T08:00:00.000Z') // 10:00 → 11:00 Cairo
    expect(addWorkingHours(new Date('2027-01-10T08:00:00Z'), 1).toISOString()).toBe('2027-01-10T09:00:00.000Z')
    expect(new Date(openMoment('2027-07-10', 8)).toISOString()).toBe('2027-07-10T05:00:00.000Z')
    expect(new Date(openMoment('2027-01-10', 8)).toISOString()).toBe('2027-01-10T06:00:00.000Z')
  })
})
