import { describe, expect, it } from 'vitest'
import { changesSchema, parseSubject, riskyGiven, subjectKey, templateChanges } from '@/lib/access/rules'
import { isRisky } from '@/lib/job-titles/rules'

describe('easier permissions page — rules (owner 4/12, piece ج)', () => {
  it('a subject is a role, a title or a person', () => {
    expect(parseSubject('ROLE:SECRETARY')).toEqual({ kind: 'ROLE', id: 'SECRETARY' })
    expect(parseSubject('TITLE:cm1abc2def')).toEqual({ kind: 'TITLE', id: 'cm1abc2def' })
    expect(parseSubject('USER:e2e-bm-user')).toEqual({ kind: 'USER', id: 'e2e-bm-user' })
    expect(parseSubject('GROUP:x1')).toBeNull()
    expect(parseSubject('ROLE:; drop')).toBeNull()
    expect(parseSubject(null)).toBeNull()
    expect(subjectKey({ kind: 'ROLE', id: 'ADMIN' })).toBe('ROLE:ADMIN')
  })
  it('only sensitive things being GIVEN ask first', () => {
    const c = [{ resource: 'refunds', action: 'approve', allowed: true }, { resource: 'groups', action: 'read', allowed: true }, { resource: 'fees', action: 'create', allowed: false }, { resource: 'fees', action: 'update', allowed: null }]
    expect(riskyGiven(c, isRisky).map((x) => x.resource)).toEqual(['refunds'])
  })
  it('S313 least access: everything off except «see» on the template parts (never turns «see» on)', () => {
    const cur = (r: string, a: string) => (r === 'students' ? true : r === 'fees' && a === 'read')
    const out = templateChanges(['students', 'attendance'], ['students', 'fees', 'attendance'], cur)
    expect(out.every((c) => c.allowed === false)).toBe(true)
    expect(out.some((c) => c.resource === 'students' && c.action === 'read')).toBe(false)
    expect(out.some((c) => c.resource === 'students' && c.action === 'update')).toBe(true)
    expect(out).toContainEqual({ resource: 'fees', action: 'read', allowed: false })
    expect(out.some((c) => c.resource === 'attendance')).toBe(false)
  })
  it('changes are checked', () => {
    expect(changesSchema.safeParse({ subject: 'ROLE:SECRETARY', changes: [{ resource: 'fees', action: 'read', allowed: null }] }).success).toBe(true)
    expect(changesSchema.safeParse({ subject: 'ROLE:SECRETARY', changes: [] }).success).toBe(false)
    expect(changesSchema.safeParse({ subject: 'ROLE:SECRETARY', changes: [{ resource: 'fees', action: 'fly', allowed: true }] }).success).toBe(false)
  })
})
