import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/contacts/contact-log', () => ({ staffNames: async () => new Map() }))

import { describeChange } from '@/lib/security/permission-log'
import { withConflictRetry } from '@/lib/db/retry'
import { takeRecentBusy, BUSY_MESSAGE } from '@/lib/month-close/refusal'

const names = new Map([['u1', 'Mona']])
const places = new Map([['c1', 'Dahar']])

describe('owner 5/12 batch A — permission log lines (S25)', () => {
  it('role rule from the Permissions page', () => {
    expect(describeChange('RolePermission', 'UPDATE', { role: 'SECRETARY', resource: 'refunds', action: 'approve', isEnabled: true }, names, places)!.ar).toBe('SECRETARY · refunds:approve · مسموح')
  })
  it('a person rule (auto log) names the person; a removed rule says so', () => {
    expect(describeChange('UserPermissionOverride', 'CREATE', { auto: true, after: { userId: 'u1', resource: 'wallet', action: 'approve', allowed: false } }, names, places)!.en).toBe('Mona · wallet:approve · blocked')
    expect(describeChange('LocationPermissionOverride', 'DELETE', { auto: true, before: { campusId: 'c1', role: 'ALL', resource: 'fees', action: 'read', allowed: true } }, names, places)!.ar).toBe('Dahar · fees:read · القاعدة اتشالت')
  })
  it('many rules at once, and a role change on a user (other user changes are skipped)', () => {
    expect(describeChange('UserPermissionOverride', 'DELETE_MANY', { auto: true, count: 3 }, names, places)!.en).toBe('3 rule(s) removed')
    expect(describeChange('User', 'UPDATE', { auto: true, changed: { role: ['SECRETARY', 'ADMIN'] } }, names, places)!.en).toBe('role SECRETARY → ADMIN')
    expect(describeChange('User', 'UPDATE', { auto: true, changed: { phone: ['1', '2'] } }, names, places)).toBeNull()
  })
})

describe('owner 5/12 batch A — S28 busy message', () => {
  it('after the last retry of a conflict the person gets the Arabic «try again» once', async () => {
    const conflict = Object.assign(new Error('Deadlock found'), { code: 'P2034' })
    await expect(withConflictRetry(async () => { throw conflict }, 2)).rejects.toThrow('Deadlock')
    expect(takeRecentBusy()).toBe(true)
    expect(takeRecentBusy()).toBe(false)
    expect(BUSY_MESSAGE).toContain('جرّب تاني')
  })
  it('a normal error is not marked busy', async () => {
    await expect(withConflictRetry(async () => { throw new Error('boom') }, 2)).rejects.toThrow('boom')
    expect(takeRecentBusy()).toBe(false)
  })
})
