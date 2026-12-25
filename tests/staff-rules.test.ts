import { describe, expect, it } from 'vitest'
import { endServiceSchema, explain, leftBehind, managerProblem, matches, staffStatus, type Layers } from '@/lib/staff/rules'

const layers = (over: Partial<Layers> = {}): Layers => ({
  role: 'SECRETARY', temporary: new Set(), person: new Map(), place: new Map(), title: null,
  rolePage: () => undefined, code: (r) => r === 'students', ...over,
})

describe('staff — where a permission comes from (owner 4/12, piece أ)', () => {
  it('same order as checkPermission: temporary > person > place > title > role page > code', () => {
    const l = layers({
      temporary: new Set(['fees:approve']),
      person: new Map([['fees:approve', false], ['groups:read', false]]),
      place: new Map([['groups:read', true], ['expenses:read', true]]),
      title: new Map([['expenses:read', false], ['discounts:create', false]]),
      rolePage: (r, a) => (r === 'discounts' && a === 'create' ? true : r === 'wallet' ? false : undefined),
    })
    expect(explain(l, 'fees', 'approve')).toEqual({ allowed: true, from: 'TEMPORARY' })
    expect(explain(l, 'groups', 'read')).toEqual({ allowed: false, from: 'PERSON' })
    expect(explain(l, 'expenses', 'read')).toEqual({ allowed: true, from: 'PLACE' })
    expect(explain(l, 'discounts', 'create')).toEqual({ allowed: false, from: 'TITLE' })
    expect(explain(l, 'wallet', 'read')).toEqual({ allowed: false, from: 'ROLE_PAGE' })
    expect(explain(l, 'students', 'read')).toEqual({ allowed: true, from: 'CODE' })
    expect(explain(l, 'crm', 'read')).toEqual({ allowed: false, from: 'CODE' })
  })
  it('a Super Admin has everything', () => {
    expect(explain(layers({ role: 'SUPER_ADMIN', person: new Map([['x:read', false]]) }), 'x', 'read')).toEqual({ allowed: true, from: 'SUPER_ADMIN' })
  })
  it('status: stopped beats leave', () => {
    expect(staffStatus(false, true)).toBe('STOPPED')
    expect(staffStatus(true, true)).toBe('ON_LEAVE')
    expect(staffStatus(true, false)).toBe('ACTIVE')
  })
  it('S309: a manager is never yourself and never makes a circle', () => {
    const m = new Map<string, string | null>([['b', 'c'], ['c', 'a']])
    expect(managerProblem('a', 'a', m)).toBe('SELF')
    expect(managerProblem('a', 'b', m)).toBe('LOOP')
    expect(managerProblem('d', 'b', m)).toBeNull()
    expect(managerProblem('a', null, m)).toBeNull()
  })
  it('S307: end of service needs a reason; tasks and CRM move by default, groups only when asked', () => {
    expect(endServiceSchema.safeParse({ reason: '', handTo: null }).success).toBe(false)
    const v = endServiceSchema.parse({ reason: 'left the company', handTo: null })
    expect([v.moveTasks, v.moveCrm, v.moveGroups]).toEqual([true, true, false])
  })
  it('search matches any part, empty matches all', () => {
    expect(matches('استق', ['Ali', null, 'موظف استقبال'])).toBe(true)
    expect(matches('zz', ['Ali'])).toBe(false)
    expect(matches('', ['x'])).toBe(true)
  })
  it('S2583: stopping someone names what stays with them', () => {
    const h = { openTasks: 2, crmOwned: 0, groups: 1 }
    expect(leftBehind(h)).toEqual({ groups: 1, tasks: 2, crm: 0 })
    expect(leftBehind(h, { tasks: true, crm: true })).toEqual({ groups: 1, tasks: 0, crm: 0 })
    expect(leftBehind(h, { tasks: true, crm: true, groups: true })).toBeNull()
  })
})
