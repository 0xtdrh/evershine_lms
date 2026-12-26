import { describe, expect, it } from 'vitest'
import { DEFAULT_WEEKLY, checkinDue, newPromises, nearMeeting, planProblem, sheetDue, teamReasons, topChanges, weekDays, weekKey, weeklySchema, withDiff, type Metric } from '@/lib/weekly/rules'
import { familyHealth } from '@/lib/crm/bodies'

const m = (key: string, now: number | null, prev: number | null, higherIsBetter = true, unit: Metric['unit'] = 'count'): Metric => ({ key, en: key, ar: key, now, prev, higherIsBetter, unit })

describe('the week (Saturday … Friday)', () => {
  it('is named by its Friday', () => {
    expect(weekKey('2026-12-26')).toBe('2027-01-01') // a Saturday opens the next one
    expect(weekKey('2027-01-01')).toBe('2027-01-01')
    expect(weekDays('2027-01-01')).toEqual({ from: '2026-12-26', to: '2027-01-01' })
  })
  it('asks from Thursday until the week closes, never on the Saturday after', () => {
    expect(checkinDue(DEFAULT_WEEKLY, '2026-12-30')).toBe(false) // Wednesday
    expect(checkinDue(DEFAULT_WEEKLY, '2026-12-31')).toBe(true)
    expect(checkinDue(DEFAULT_WEEKLY, '2027-01-01')).toBe(true)
    expect(checkinDue(DEFAULT_WEEKLY, '2027-01-02')).toBe(false)
    expect(checkinDue({ ...DEFAULT_WEEKLY, checkinOn: false }, '2026-12-31')).toBe(false)
  })
})

describe('the meeting sheet', () => {
  const s = weeklySchema.parse({ branchOn: true, branchDay: 6, branchTime: '12:00', instructorsOn: true, instructorsDay: 5, instructorsTime: '18:00' })
  it('is made in the hour before, not earlier and not at night', () => {
    expect(sheetDue(s, 'BRANCH', '2026-12-26', '10:59', null)).toBe(false)
    expect(sheetDue(s, 'BRANCH', '2026-12-26', '11:00', null)).toBe(true)
    expect(sheetDue(s, 'BRANCH', '2026-12-26', '15:01', null)).toBe(false)
    expect(sheetDue(s, 'BRANCH', '2026-12-27', '11:30', null)).toBe(false)
    expect(sheetDue(DEFAULT_WEEKLY, 'BRANCH', '2026-12-26', '11:30', null)).toBe(false) // off until a time is chosen
  })
  it('the instructors meet every two weeks', () => {
    expect(sheetDue(s, 'INSTRUCTORS', '2027-01-01', '17:30', null)).toBe(true)
    expect(sheetDue(s, 'INSTRUCTORS', '2027-01-08', '17:30', '2027-01-01')).toBe(false)
    expect(sheetDue(s, 'INSTRUCTORS', '2027-01-15', '17:30', '2027-01-01')).toBe(true)
  })
  it('refuses an hour that is not one', () => expect(() => weeklySchema.parse({ branchTime: '25:00' })).toThrow())
  it('three numbers that moved, the biggest first; the still ones and the unknown are left out', () => {
    const r = topChanges([m('a', 10, 10), m('b', null, 5), m('attendance', 60, 90, true, 'pct'), m('new', 6, 2), m('complaints', 4, 3, false), m('sessions', 20, 19)])
    expect(r.map((x) => x.key)).toEqual(['new', 'attendance', 'complaints'])
    expect(r.map((x) => [x.diff, x.good])).toEqual([[4, true], [-30, false], [1, false]])
    expect(withDiff(m('b', null, 5)).diff).toBeNull()
  })
  it('never shows money to the whole team', () => {
    const h = familyHealth({ attendancePct: 40, overdueDays: 20, openComplaints: 0, lowRatings: 0, renewalNo: false, daysSinceAttended: 20 } as never)
    expect(h.reasons.length).toBe(3)
    expect(teamReasons(h.reasons).map((r) => r.en).join()).not.toMatch(/Payment/)
    expect(teamReasons([{ en: 'x', ar: 'x', money: true }])).toEqual([])
  })
})

describe('promises', () => {
  it('saving again adds only what is new, five at most', () => {
    const old = [{ text: 'Call Ahmed', taskId: 't1' }]
    expect(newPromises(old, ['call  ahmed', 'Order kits', 'Order kits', ' ', 'x'])).toEqual(['Order kits'])
    expect(newPromises(old, ['aa', 'bb', 'cc', 'dd', 'ee', 'ff'])).toHaveLength(4)
  })
})

describe('S2791 a meeting with no fixed day', () => {
  it('takes a coming hour only, within 90 days', () => {
    expect(planProblem('2026-12-25', '17:00', '2026-12-26', '12:00')).toBe('PAST')
    expect(planProblem('2026-12-26', '12:00', '2026-12-26', '12:00')).toBe('PAST')
    expect(planProblem('2026-12-26', '12:01', '2026-12-26', '12:00')).toBeNull()
    expect(planProblem('2027-04-30', '12:00', '2026-12-26', '12:00')).toBe('FAR')
  })
  it('makes its sheet in the hour before it', () => {
    expect(nearMeeting('17:00', '15:59')).toBe(false)
    expect(nearMeeting('17:00', '16:00')).toBe(true)
    expect(nearMeeting('17:00', '20:01')).toBe(false)
  })
})
