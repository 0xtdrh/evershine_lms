import { describe, expect, it } from 'vitest'
import { dripDays, dripStates, opensToday, parseDrip } from '@/lib/recorded/drip'

// 2026-12-05 is a Saturday
describe('S73 lessons open little by little', () => {
  it('every 2 days, the first lesson at once', () => {
    const c = parseDrip({ mode: 'EVERY_DAYS', everyDays: 2 })!
    expect(dripDays(c, '2026-12-05', 4)).toEqual(['2026-12-05', '2026-12-07', '2026-12-09', '2026-12-11'])
  })
  it('on weekdays (Saturday + Tuesday), first 2 open at once', () => {
    const c = parseDrip({ mode: 'WEEKDAYS', weekdays: [6, 2], firstOpen: 2 })!
    expect(dripDays(c, '2026-12-05', 5)).toEqual(['2026-12-05', '2026-12-05', '2026-12-08', '2026-12-12', '2026-12-15'])
  })
  it('3 a week, spread over the week', () => {
    const c = parseDrip({ mode: 'PER_WEEK', perWeek: 3 })!
    const d = dripDays(c, '2026-12-05', 7)
    expect(d.filter((x) => x! <= '2026-12-12').length).toBe(4) // the first + 3 in the first week
  })
  it('fixed dates; lessons past the list never open by date', () => {
    const c = parseDrip({ mode: 'DATES', dates: ['2026-12-10', '2026-12-01', '2026-12-20'] })!
    expect(dripDays(c, '2026-12-05', 4)).toEqual(['2026-12-05', '2026-12-10', '2026-12-20', null])
  })
  it('no lesson on Fridays or holidays: it moves to the next day', () => {
    const c = parseDrip({ mode: 'EVERY_DAYS', everyDays: 1, skipFridays: true, skipHolidays: true })!
    expect(dripDays(c, '2026-12-09', 4, new Set(['2026-12-12']))).toEqual(['2026-12-09', '2026-12-10', '2026-12-13', '2026-12-14'])
  })
  it('a cohort starts together; the hour counts (Cairo); finishing a lesson opens the next one at once', () => {
    const c = parseDrip({ mode: 'EVERY_DAYS', everyDays: 7, cohortStart: '2026-12-01', releaseHour: 17, aheadIfDone: true })!
    const before = dripStates(c, '2026-12-05', 3, new Date('2026-12-08T14:00:00Z')) // 16:00 Cairo
    expect(before.map((s) => s.open)).toEqual([true, false, false])
    const after = dripStates(c, '2026-12-05', 3, new Date('2026-12-08T15:30:00Z')) // 17:30 Cairo
    expect(after.map((s) => s.open)).toEqual([true, true, false])
    expect(dripStates(c, '2026-12-05', 3, new Date('2026-12-08T15:30:00Z'), [true, true]).map((s) => s.open)).toEqual([true, true, true])
  })
  it('a lesson closes N days after it opened (unless finished)', () => {
    const c = parseDrip({ mode: 'EVERY_DAYS', everyDays: 1, closeAfterDays: 3 })!
    const s = dripStates(c, '2026-12-01', 2, new Date('2026-12-10T12:00:00Z'), [false, true])
    expect(s[0]).toMatchObject({ open: false, closed: true })
    expect(s[1].open).toBe(true)
  })
  it('a message the day a lesson opens; nonsense settings = no drip', () => {
    const c = parseDrip({ mode: 'EVERY_DAYS', everyDays: 2 })!
    expect(opensToday(c, '2026-12-05', 4, '2026-12-07')).toEqual([1])
    expect(parseDrip({ mode: 'WEEKDAYS', weekdays: [] })).toBeNull()
    expect(parseDrip({ mode: 'X' })).toBeNull()
  })
})
