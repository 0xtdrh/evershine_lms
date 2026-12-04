import { describe, expect, it } from 'vitest'
import { endingSoon, extraActions, grantProblem, type GrantInput } from '@/lib/permissions/temporary-rules'

const now = new Date('2026-12-04T10:00:00Z')
const day = (n: number) => new Date(now.getTime() + n * 86_400_000)
const base: GrantInput = { granter: { id: 'a', role: 'ADMIN' }, target: { id: 's', role: 'SECRETARY', isActive: true }, resource: 'fees', actions: ['update'], endsAt: day(7), reason: 'accountant on leave' }
const has = (r: string, a: string) => r === 'fees' && ['read', 'update'].includes(a)

describe('temporary permissions (step 4, owner 4/12)', () => {
  it('an admin gives what he has, for up to 30 days, with a reason', () => {
    expect(grantProblem(base, now, has)).toBeNull()
    expect(grantProblem({ ...base, actions: ['approve'] }, now, has)).toMatch(/مش عندك/)
    expect(grantProblem({ ...base, endsAt: day(31) }, now, has)).toMatch(/30/)
    expect(grantProblem({ ...base, endsAt: day(-1) }, now, has)).toMatch(/after|بعد/)
    expect(grantProblem({ ...base, reason: '' }, now, has)).toMatch(/السبب/)
  })
  it('never to himself, never to a parent / student, only SA or Admin give; SA may give anything', () => {
    expect(grantProblem({ ...base, target: { ...base.target, id: 'a' } }, now, has)).toMatch(/نفسك/)
    expect(grantProblem({ ...base, target: { ...base.target, role: 'PARENT' } }, now, has)).toMatch(/موظف/)
    expect(grantProblem({ ...base, granter: { id: 'b', role: 'BRANCH_MANAGER' } }, now, has)).toMatch(/السوبر أدمن/)
    expect(grantProblem({ ...base, granter: { id: 'sa', role: 'SUPER_ADMIN' }, actions: ['approve', 'delete'] }, now, () => false)).toBeNull()
  })
  it('adds actions only while it runs; warns once a day before the end', () => {
    const g = { resource: 'fees', actions: ['update'], startsAt: day(-1), endsAt: day(0.5), revokedAt: null }
    expect([...extraActions([g], 'fees', now)]).toEqual(['update'])
    expect(extraActions([g], 'fees', day(1)).size).toBe(0)
    expect(extraActions([{ ...g, revokedAt: now }], 'fees', now).size).toBe(0)
    expect(endingSoon([g], now)).toHaveLength(1)
    expect(endingSoon([{ ...g, warnedAt: now }], now)).toHaveLength(0)
  })
})
