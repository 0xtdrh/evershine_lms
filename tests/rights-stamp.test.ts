import { describe, expect, it, vi } from 'vitest'
import { hearRightsChanges, onRightsChanged, rightsTouched, stampRights } from '@/lib/cache/rights-stamp'

describe('S2526: a right that changed reaches every copy of the server', () => {
  it('knows which writes can change a right, and whose', () => {
    expect(rightsTouched('User', 'update', { where: { id: 'u1' }, data: { isActive: false } })).toBe('u1')
    expect(rightsTouched('User', 'update', { where: { id: 'u1' }, data: { lastLogin: new Date() } })).toBeNull()
    expect(rightsTouched('User', 'updateMany', { where: { partnerId: 'p' }, data: { isActive: false } })).toBe('*')
    expect(rightsTouched('User', 'create', { data: { role: 'ADMIN' } })).toBeNull()
    expect(rightsTouched('RolePermission', 'delete', { where: { id: 'r' } })).toBe('*')
    expect(rightsTouched('SubjectOffering', 'update', { where: { id: 'o' }, data: { teacherId: 't2' } })).toBe('*')
    expect(rightsTouched('SubjectOffering', 'update', { where: { id: 'o' }, data: { sessionPay: 10 } })).toBeNull()
    expect(rightsTouched('Secretary', 'update', { where: { id: 's' }, data: { campusId: 'c2' } })).toBe('*')
    expect(rightsTouched('ClassSection', 'update', { where: { id: 'g' }, data: { status: 'COMPLETED' } })).toBe('*')
    expect(rightsTouched('ClassSection', 'update', { where: { id: 'g' }, data: { className: 'x' } })).toBeNull()
    expect(rightsTouched('Student', 'delete', { where: { id: 's' } })).toBeNull()
  })

  it('looks once every 3 seconds, forgets the named people, and a failure changes nothing', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-25T10:00:00Z') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const forgotten: (string | null)[] = []
    onRightsChanged((who) => forgotten.push(who))
    let rows: { key: string }[] = []
    const db = { rateLimitHit: { create: vi.fn(async ({ data }: { data: { key: string } }) => { rows.push(data) }), findMany: vi.fn(async () => rows) } }
    await stampRights(db, 'u1')
    await Promise.all([hearRightsChanges(db), hearRightsChanges(db)])
    expect(forgotten).toEqual(['u1'])
    await hearRightsChanges(db)
    expect(db.rateLimitHit.findMany).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(3_001)
    await stampRights(db, '*')
    await hearRightsChanges(db)
    expect(forgotten).toEqual(['u1', null])
    vi.advanceTimersByTime(3_001)
    db.rateLimitHit.findMany.mockRejectedValueOnce(new Error('down'))
    await hearRightsChanges(db)
    vi.advanceTimersByTime(3_001)
    rows = []
    await hearRightsChanges(db)
    expect(forgotten).toEqual(['u1', null])
    vi.useRealTimers()
  })
})
