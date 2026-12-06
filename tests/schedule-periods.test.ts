import { describe, expect, it } from 'vitest'
import { buildOccurrences, upcomingSessions, weeklySlotsOn, type PeriodTimes, type Slot } from '@/lib/groups/schedule-calendar'
import { moveTimes, noticeStep, periodSchema, timeClashes } from '@/lib/periods/rules'

// 2027-02-07 is a Sunday
const normal: Slot[] = [{ dayOfWeek: 0, time: '16:00' }, { dayOfWeek: 3, time: '16:00' }]
const ramadan: PeriodTimes = { from: '2027-02-08', to: '2027-03-09', slots: [{ dayOfWeek: 1, time: '20:30' }] }

describe('1-ج temporary times — which times on a date', () => {
  it('inside the period = the period times, outside = the normal ones; off = none', () => {
    expect(weeklySlotsOn(normal, [ramadan], '2027-02-07')).toEqual(normal)
    expect(weeklySlotsOn(normal, [ramadan], '2027-02-08')).toEqual(ramadan.slots)
    expect(weeklySlotsOn(normal, [ramadan], '2027-03-10')).toEqual(normal)
    expect(weeklySlotsOn(normal, [{ ...ramadan, slots: null }], '2027-02-15')).toEqual([])
  })
  it('the next sessions follow the period, then go back by themselves', () => {
    const s = upcomingSessions({ slots: normal, from: '2027-02-07', count: 7, periods: [ramadan] })
    expect(s.map((x) => `${x.date} ${x.time}`)).toEqual([
      '2027-02-07 16:00', '2027-02-08 20:30', '2027-02-15 20:30', '2027-02-22 20:30', '2027-03-01 20:30', '2027-03-08 20:30', '2027-03-10 16:00',
    ])
  })
  it('the calendar numbers the period sessions like any others', () => {
    const occ = buildOccurrences({ id: 'g', slots: normal, completed: false, cycleStart: '2027-02-01', sessionsPerCycle: 8, heldDates: [], cancelledDates: [], periods: [ramadan] }, '2027-02-07', '2027-02-17', '2027-02-07')
    expect(occ.map((o) => `${o.date} ${o.time} #${o.sessionNumber}`)).toEqual(['2027-02-07 16:00 #1', '2027-02-08 20:30 #2', '2027-02-15 20:30 #3'])
  })
  it('a group with no normal times still gets its period sessions', () => {
    expect(upcomingSessions({ slots: [], from: '2027-02-08', count: 1, periods: [ramadan] })).toHaveLength(1)
  })
})

describe('1-ج «move them all» (owner: by hours AND «all at one time»)', () => {
  const s: Slot[] = [{ dayOfWeek: 0, time: '10:00' }, { dayOfWeek: 0, time: '16:00' }, { dayOfWeek: 2, time: '18:30' }]
  it('+3 hours for sessions from 15:00', () => {
    const r = moveTimes(s, { fromTime: '15:00', shiftHours: 3 })
    expect(r.slots.map((x) => x.time)).toEqual(['10:00', '19:00', '21:30'])
    expect(r.moved).toBe(2)
  })
  it('every morning session at 11:00', () => {
    expect(moveTimes(s, { untilTime: '12:00', setTime: '11:00' }).slots[0].time).toBe('11:00')
  })
  it('never jumps to another day', () => {
    const r = moveTimes([{ dayOfWeek: 1, time: '22:00' }], { shiftHours: 3 })
    expect(r).toMatchObject({ moved: 0, skipped: 1 })
    expect(r.slots[0].time).toBe('22:00')
  })
})

describe('1-ج clashes, period form, family messages', () => {
  it('same instructor, same day + time = a clash', () => {
    const c = timeClashes([{ groupId: 'a', teacherId: 't', slots: [{ dayOfWeek: 1, time: '20:30' }] }, { groupId: 'b', teacherId: 't', slots: [{ dayOfWeek: 1, time: '20:30' }] }, { groupId: 'c', teacherId: 'u', slots: [{ dayOfWeek: 1, time: '20:30' }] }])
    expect(c).toEqual([{ teacherId: 't', dayOfWeek: 1, time: '20:30', groupIds: ['a', 'b'] }])
  })
  it('the end is after the start, 3 months at most', () => {
    expect(periodSchema.safeParse({ name: 'Ramadan', fromDate: '2027-02-08', toDate: '2027-03-09' }).success).toBe(true)
    expect(periodSchema.safeParse({ name: 'Ramadan', fromDate: '2027-03-09', toDate: '2027-02-08' }).success).toBe(false)
    expect(periodSchema.safeParse({ name: 'Ramadan', fromDate: '2027-01-01', toDate: '2027-06-01' }).success).toBe(false)
  })
  it('families: 5 days before (owner), the day before, «back to normal» after — each once', () => {
    const p = { fromDate: '2027-02-08', toDate: '2027-03-09', noticeDays: 5, noticeSentAt: null, dayBeforeSentAt: null, endSentAt: null }
    expect(noticeStep(p, '2027-02-02')).toBeNull()
    expect(noticeStep(p, '2027-02-03')).toBe('BEFORE')
    expect(noticeStep({ ...p, noticeSentAt: new Date() }, '2027-02-05')).toBeNull()
    expect(noticeStep({ ...p, noticeSentAt: new Date() }, '2027-02-07')).toBe('DAY_BEFORE')
    expect(noticeStep(p, '2027-02-20')).toBeNull()
    expect(noticeStep(p, '2027-03-10')).toBe('END')
    expect(noticeStep({ ...p, endSentAt: new Date() }, '2027-03-10')).toBeNull()
    expect(noticeStep(p, '2027-03-20')).toBeNull() // too late to say it
  })
})

describe('endTime (owner 7/12: show «until» next to each time)', () => {
  it('adds the session length, wraps past midnight', async () => {
    const { endTime } = await import('@/lib/periods/rules')
    expect(endTime('20:00', 90)).toBe('21:30')
    expect(endTime('16:45', 60)).toBe('17:45')
    expect(endTime('23:30', 90)).toBe('01:00')
  })
})
