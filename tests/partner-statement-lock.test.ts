import { describe, expect, it, vi } from 'vitest'

const keys: string[] = []
vi.mock('@/lib/db/named-lock', () => ({ withNamedLock: async (key: string) => { keys.push(key); return { ok: true, value: null } } }))
vi.mock('@/lib/prisma', () => ({ prisma: { partnerStatement: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'gone' ? null : { partnerId: 'p1' }) } } }))
vi.mock('@/lib/notifications/events', () => ({ notifyUsers: vi.fn(), usersWithPermission: vi.fn() }))

import { addPayment, approveStatement, deleteDraft, makeStatement, recalculate } from '@/lib/partners/statement-engine'

describe('statements of one partner change one after the other (night 25/12)', () => {
  it('a payment on September and the approval of October wait for each other (else the money is asked for twice)', async () => {
    await addPayment('u', 'september', { direction: 'PARTNER_TO_TECHNOVA', amount: 1, method: 'Cash', paidAt: '2026-10-20' })
    await approveStatement('u', 'october')
    await deleteDraft('u', 'october')
    await recalculate('u', 'october')
    await makeStatement('u', 'p1', null, new Date('2026-11-01'), new Date('2026-11-30'))
    expect(keys).toHaveLength(5)
    expect(new Set(keys)).toEqual(new Set(['tn-pst:p1']))
  })
  it('a statement that is not there takes no lock', async () => {
    keys.length = 0
    expect(await deleteDraft('u', 'gone')).toMatchObject({ ok: false, code: 'NOT_FOUND' })
    expect(keys).toEqual([])
  })
})
