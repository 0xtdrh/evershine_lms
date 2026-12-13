import { describe, expect, it } from 'vitest'
import { DEFAULT_SHIFT_LISTS, cleanShiftList, cleanTemplate, leaderboard, mergeTemplates, projectSuggestions, taskPoints } from '@/lib/work/more-rules'
import { TEMPLATES } from '@/lib/work/rules'

describe('tasks batch 3-b — templates on the screen', () => {
  it('a typed template is cleaned (days kept in range, tasks sorted, unknown role = owner); problems are named', () => {
    const r = cleanTemplate({ key: 'SCHOOL_TRIP', ar: 'رحلة مدرسة', days: 10, tasks: [{ ar: 'الأتوبيس', day: 5, role: 'ACCOUNTANT' }, { ar: 'الموافقات', day: 99, role: 'NOPE' }, { ar: '' }] })
    expect(r.ok && r.value.tasks.map((t) => [t.ar, t.day, t.role])).toEqual([['الأتوبيس', 5, 'ACCOUNTANT'], ['الموافقات', 10, 'OWNER']])
    expect(cleanTemplate({ key: 'x', ar: '', days: 0, tasks: [] })).toEqual({ ok: false, problems: ['KEY', 'NAME', 'DAYS', 'TASKS'] })
  })
  it('a change to a built-in template wins, a switched-off one is marked, a new one is added', () => {
    const list = mergeTemplates([
      { key: 'EVENT', active: true, data: { ar: 'فعالية معدّلة', days: 5, tasks: [{ ar: 'خطوة', day: 1 }] } },
      { key: 'CAMPAIGN', active: false, data: {} },
      { key: 'SCHOOL_TRIP', active: true, data: { ar: 'رحلة', days: 3, tasks: [{ ar: 'أ', day: 0 }] } },
    ])
    expect(list.find((t) => t.key === 'EVENT')).toMatchObject({ ar: 'فعالية معدّلة', changed: true, builtIn: true })
    expect(list.find((t) => t.key === 'CAMPAIGN')).toMatchObject({ active: false, changed: false })
    expect(list.find((t) => t.key === 'SCHOOL_TRIP')).toMatchObject({ builtIn: false, active: true })
    expect(list.length).toBe(TEMPLATES.length + 1)
  })
})

describe('tasks batch 3-b — suggested projects, shift lists, points', () => {
  it('suggests a project for a new branch / track / staff member (14 days) and the month end (from day 25), each once', () => {
    const now = new Date('2026-12-26T10:00:00Z')
    const s = projectSuggestions({
      today: '2026-12-26',
      campuses: [{ id: 'c1', name: 'الجونة', createdAt: now }, { id: 'c0', name: 'قديم', createdAt: new Date('2026-01-01') }],
      tracks: [{ id: 't1', name: 'AI', createdAt: now }], staff: [{ id: 'u1', name: 'منى', createdAt: now }],
      existingRefs: new Set(['NEW_TRACK:t1']),
    })
    expect(s.map((x) => x.key)).toEqual(['NEW_BRANCH:c1', 'STAFF_ONBOARDING:u1', 'MONTH_END:2026-12'])
  })
  it('a partner place is a new partner, not a branch; «فرع» is never written twice (14/12)', () => {
    const now = new Date('2026-12-14T10:00:00Z')
    const s = projectSuggestions({ today: '2026-12-14', campuses: [{ id: 'p', name: 'مدرسة النيل', createdAt: now, kind: 'PARTNER' }, { id: 'b', name: 'فرع الجونة', createdAt: now, kind: 'MAIN' }], tracks: [], staff: [], existingRefs: new Set() })
    expect(s.map((x) => [x.template, x.title])).toEqual([['SCHOOL_PARTNER', 'بداية الشغل في مدرسة النيل'], ['NEW_BRANCH', 'فتح فرع الجونة']])
  })
  it('the open / close lists fall back to the default', () => {
    expect(cleanShiftList([' a ', '', 5], ['x'])).toEqual(['a'])
    expect(cleanShiftList([], DEFAULT_SHIFT_LISTS.OPEN_BRANCH)).toHaveLength(5)
  })
  it('points: on time only; important and automatic tasks count more; the leaderboard', () => {
    expect(taskPoints({ onTime: true, priority: 'NORMAL', autoKind: null })).toBe(1)
    expect(taskPoints({ onTime: true, priority: 'URGENT', autoKind: 'CRM_NEW' })).toBe(3)
    // hunt 8/12: a manual task you gave yourself earns nothing; one from a manager or the system still counts
    expect(taskPoints({ onTime: true, priority: 'URGENT', autoKind: null, assigneeId: 'u1', createdById: 'u1' })).toBe(0)
    expect(taskPoints({ onTime: true, priority: 'URGENT', autoKind: null, assigneeId: 'u1', createdById: 'm1' })).toBe(2)
    expect(taskPoints({ onTime: true, priority: 'NORMAL', autoKind: 'CRM_NEW', assigneeId: 'u1', createdById: 'u1' })).toBe(2)
    expect(taskPoints({ onTime: false, priority: 'URGENT', autoKind: null })).toBe(0)
    expect(leaderboard([{ assigneeId: 'a', points: 2 }, { assigneeId: 'b', points: 3 }, { assigneeId: 'a', points: 2 }, { assigneeId: 'c', points: 0 }])).toEqual([{ id: 'a', points: 4 }, { id: 'b', points: 3 }])
  })
})
