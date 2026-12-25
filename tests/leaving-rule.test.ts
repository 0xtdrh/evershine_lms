import { beforeEach, describe, expect, it, vi } from 'vitest'

// The security chat's case with its numbers: T1 gave one session at 100, the group moved to T3, then T3 got a group rate of 300.
const db = vi.hoisted(() => ({
  audit: [] as { entityId: string; action: string; changes: unknown }[],
  offering: { classSectionId: 'g1', teacherId: 'T1' as string | null, overridePerSessionAmount: null as number | null },
}))
vi.mock('@/lib/prisma', () => ({ prisma: { auditLog: { findMany: async ({ where }: { where: { entityId: string; action: string } }) => db.audit.filter((a) => a.entityId === where.entityId && a.action === where.action).reverse() } } }))
import { keepLeavingRules, leavingRule, ruleWhenLeft } from '@/lib/teachers/leaving-rule'

const tx = {
  subjectOffering: { findMany: async () => (db.offering.teacherId ? [{ ...db.offering }] : []) },
  auditLog: { createMany: async ({ data }: { data: typeof db.audit }) => { db.audit.push(...data) } },
} as never
const handTo = async (to: string) => { await keepLeavingRules(tx, {}, to, 'admin'); db.offering.teacherId = to }

describe('S2581: the price of a session already given', () => {
  beforeEach(() => { db.audit = []; db.offering = { classSectionId: 'g1', teacherId: 'T1', overridePerSessionAmount: null } })
  it('never becomes the new instructor’s rate (his own 100 applies: no group rule was his)', async () => {
    await handTo('T3'); db.offering.overridePerSessionAmount = 300
    expect((await leavingRule('g1', 'T1'))!.overridePerSessionAmount).toBeNull()
  })
  it('keeps the special rate he had himself', async () => {
    db.offering.overridePerSessionAmount = 150
    await handTo('T3'); db.offering.overridePerSessionAmount = 300; await handTo('T4')
    expect((await leavingRule('g1', 'T1'))!.overridePerSessionAmount).toBe(150)
    expect((await leavingRule('g1', 'T3'))!.overridePerSessionAmount).toBe(300)
  })
  it('the last time he left counts, saving the same instructor writes nothing, and an unknown one gets null', async () => {
    db.offering.overridePerSessionAmount = 150
    await handTo('T3'); await handTo('T1'); db.offering.overridePerSessionAmount = 170; await handTo('T1')
    expect(db.audit).toHaveLength(2)
    await handTo('T3')
    expect((await leavingRule('g1', 'T1'))!.overridePerSessionAmount).toBe(170)
    expect(ruleWhenLeft(db.audit, 'nobody')).toBeNull()
  })
})
