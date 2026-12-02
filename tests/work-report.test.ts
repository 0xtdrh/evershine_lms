import { describe, expect, it } from 'vitest'
import { cleanMentions, doneOnTime, needsReminder, perPerson, projectRisk, timeline, weekOf, whyLate, type ReportTask } from '@/lib/work/report-rules'

const T = (x: Partial<ReportTask>): ReportTask => ({ assigneeId: 'a', status: 'TODO', dueDate: null, doneAt: null, deadlineAt: null, autoKind: null, campusId: 'c1', createdAt: new Date('2026-12-01T08:00:00Z'), ...x })
const now = new Date('2026-12-05T12:00:00Z'), today = '2026-12-05'

describe('tasks batch 3-a — report', () => {
  it('done on time: by the deadline (automatic) or the due day (Cairo)', () => {
    expect(doneOnTime(T({ status: 'DONE', doneAt: new Date('2026-12-03T22:30:00Z'), dueDate: '2026-12-03' }))).toBe(false) // 00:30 Cairo on the 4th = late
    expect(doneOnTime(T({ status: 'DONE', doneAt: new Date('2026-12-03T20:00:00Z'), dueDate: '2026-12-03' }))).toBe(true)
    expect(doneOnTime(T({ status: 'DONE', doneAt: new Date('2026-12-03T10:00:00Z'), deadlineAt: new Date('2026-12-03T09:00:00Z') }))).toBe(false)
    expect(doneOnTime(T({ status: 'TODO' }))).toBeNull()
  })
  it('per person: on-time %, late now; the worst first', () => {
    const r = perPerson([
      T({ assigneeId: 'a', status: 'DONE', doneAt: new Date('2026-12-02T10:00:00Z'), dueDate: '2026-12-02' }),
      T({ assigneeId: 'a', status: 'DONE', doneAt: new Date('2026-12-04T10:00:00Z'), dueDate: '2026-12-02' }),
      T({ assigneeId: 'a', status: 'TODO', dueDate: '2026-12-01' }),
      T({ assigneeId: 'b', status: 'DONE', doneAt: new Date('2026-12-02T10:00:00Z'), dueDate: '2026-12-03' }),
    ], now, today)
    expect(r).toEqual([{ id: 'a', done: 2, onTime: 1, lateNow: 1, open: 1, onTimePct: 50 }, { id: 'b', done: 1, onTime: 1, lateNow: 0, open: 0, onTimePct: 100 }])
  })
  it('«why are we late»: by kind, with where it happens', () => {
    const r = whyLate([
      T({ autoKind: 'CRM_NEW', deadlineAt: new Date('2026-12-04T10:00:00Z'), campusId: 'c1' }),
      T({ autoKind: 'CRM_NEW', deadlineAt: new Date('2026-12-04T10:00:00Z'), campusId: 'c2' }),
      T({ autoKind: 'CRM_NEW', status: 'DONE', doneAt: new Date('2026-12-04T09:00:00Z'), deadlineAt: new Date('2026-12-04T10:00:00Z') }),
      T({ dueDate: '2026-12-01' }),
    ], now, today)
    expect(r[0]).toMatchObject({ kind: 'CRM_NEW', late: 2, total: 3, latePct: 67 })
    expect(r[1]).toMatchObject({ kind: 'MANUAL', late: 1 })
  })
  it('time line by Saturday weeks; tasks with no date last', () => {
    expect(weekOf('2026-12-05')).toBe('2026-12-05') // Saturday
    expect(weekOf('2026-12-10')).toBe('2026-12-05') // Thursday
    expect(timeline([{ dueDate: '2026-12-13' }, { dueDate: null }, { dueDate: '2026-12-06' }]).map((w) => [w.week, w.tasks.length])).toEqual([['2026-12-05', 1], ['2026-12-12', 1], [null, 1]])
  })
  it('a project at risk: 2 late, or 25 points behind the time gone', () => {
    expect(projectRisk({ startDate: '2026-12-01', dueDate: '2026-12-31', total: 10, done: 5, late: 2 }, '2026-12-05')).toEqual({ risk: true, reason: 'LATE' })
    expect(projectRisk({ startDate: '2026-12-01', dueDate: '2026-12-11', total: 10, done: 2, late: 0 }, '2026-12-08')).toEqual({ risk: true, reason: 'BEHIND' })
    expect(projectRisk({ startDate: '2026-12-01', dueDate: '2026-12-11', total: 10, done: 6, late: 0 }, '2026-12-08')).toEqual({ risk: false, reason: null })
  })
  it('mentions only of allowed people; a reminder the day before, once', () => {
    expect(cleanMentions(['u1', 'x', 'u1', 5], new Set(['u1', 'u2']))).toEqual(['u1'])
    expect(needsReminder({ status: 'TODO', dueDate: '2026-12-06', remindedAt: null }, '2026-12-06')).toBe(true)
    expect(needsReminder({ status: 'TODO', dueDate: '2026-12-06', remindedAt: new Date() }, '2026-12-06')).toBe(false)
    expect(needsReminder({ status: 'DONE', dueDate: '2026-12-06', remindedAt: null }, '2026-12-06')).toBe(false)
  })
})
