import { describe, expect, it } from 'vitest'
import { TEMPLATES, addDays, isLate, nextRepeat, projectProgress, sortTasks, tasksFromTemplate, templateByKey } from '@/lib/work/rules'

describe('S141 tasks & projects — templates', () => {
  it('more ready templates (owner 2/12), unique keys, every task inside the project days, in both languages', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(15)
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(TEMPLATES.length)
    for (const t of TEMPLATES) {
      expect(t.tasks.length).toBeGreaterThan(2)
      for (const x of t.tasks) { expect(x.day).toBeGreaterThanOrEqual(0); expect(x.day).toBeLessThanOrEqual(t.days); expect(x.en && x.ar).toBeTruthy() }
    }
    expect(['NEW_BRANCH', 'NEW_TRACK', 'EVENT', 'CAMPAIGN', 'CURRICULUM_UPDATE'].every((k) => templateByKey(k))).toBe(true)
  })
  it('a template makes tasks with dates from the start and the chosen people (missing role = the owner)', () => {
    const out = tasksFromTemplate(templateByKey('EVENT')!, '2026-12-01', { MARKETING: 'm1', TEACHER: 't1' }, 'own')
    expect(out[0]).toMatchObject({ dueDate: '2026-12-01', assigneeId: 'own', priority: 'HIGH' })
    expect(out[1]).toMatchObject({ dueDate: '2026-12-04', assigneeId: 'm1' })
    expect(out.find((x) => x.role === 'SECRETARY')?.assigneeId).toBe('own')
  })
})

describe('S141 tasks — dates', () => {
  it('days add across months', () => { expect(addDays('2026-12-30', 3)).toBe('2027-01-02') })
  it('late = past the date and not done', () => {
    expect(isLate({ status: 'TODO', dueDate: '2026-12-01' }, '2026-12-02')).toBe(true)
    expect(isLate({ status: 'DONE', dueDate: '2026-12-01' }, '2026-12-02')).toBe(false)
    expect(isLate({ status: 'DOING', dueDate: '2026-12-02' }, '2026-12-02')).toBe(false)
    expect(isLate({ status: 'TODO', dueDate: null }, '2026-12-02')).toBe(false)
  })
  it('repeating tasks: next date after today; a month keeps the day (31 → last day)', () => {
    expect(nextRepeat('DAILY', '2026-12-01', '2026-12-05')).toBe('2026-12-06')
    expect(nextRepeat('WEEKLY', '2026-12-01', '2026-12-02')).toBe('2026-12-08')
    expect(nextRepeat('MONTHLY', '2027-01-31', '2027-01-31')).toBe('2027-02-28')
    expect(nextRepeat('NONE', '2026-12-01', '2026-12-02')).toBeNull()
  })
  it('progress and order (late first, then date, then priority, done last)', () => {
    const tasks = [
      { id: 'a', status: 'DONE', dueDate: '2026-11-01', priority: 'URGENT' },
      { id: 'b', status: 'TODO', dueDate: '2026-12-10', priority: 'LOW' },
      { id: 'c', status: 'TODO', dueDate: '2026-12-10', priority: 'HIGH' },
      { id: 'd', status: 'DOING', dueDate: '2026-11-20', priority: 'NORMAL' },
      { id: 'e', status: 'TODO', dueDate: null, priority: 'URGENT' },
    ]
    expect(projectProgress(tasks, '2026-12-02')).toEqual({ total: 5, done: 1, late: 1, pct: 20 })
    expect(sortTasks(tasks, '2026-12-02').map((x) => x.id)).toEqual(['d', 'c', 'b', 'e', 'a'])
  })
})
