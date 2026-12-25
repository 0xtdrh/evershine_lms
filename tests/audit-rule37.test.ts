import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import { AUDITED_MODELS, sanitize, withAutoAudit } from '@/lib/audit/auto'
import { AUDIT_TYPE_AR } from '@/lib/audit/labels'

type Hook = (a: { model: string; operation: string; args: unknown; query: (x: unknown) => Promise<unknown> }) => Promise<unknown>
function client(rows: Record<string, unknown>[]) {
  const logs: Record<string, any>[] = []
  let hook!: Hook
  const model = { findUnique: async () => rows[0] ?? null, findMany: vi.fn(async () => rows) }
  const base = { auditLog: { create: async (a: { data: Record<string, unknown> }) => { logs.push(a.data) } }, refundRule: model, enrolmentCode: model, walletRule: model, teacherPlacePay: model, $extends: (e: any) => { hook = e.query.$allModels.$allOperations; return {} } }
  withAutoAudit(base as never, () => 'u1')
  return { logs, run: (m: string, operation: string, args: unknown, result: unknown) => hook({ model: m, operation, args, query: async () => result }) }
}

describe('rule 37: money rules and access leave a trace of who changed them', () => {
  it('a rules screen that deletes all and writes all again keeps the old and the new rows', async () => {
    const c = client([{ id: 'r1', scopeType: 'ALL', adminFeeValue: 50 }])
    await c.run('RefundRule', 'deleteMany', {}, { count: 1 })
    await c.run('WalletRule', 'createMany', { data: [{ kind: 'MIN_TOPUP', minAmount: 0 }] }, { count: 1 })
    expect(c.logs.map((l) => [l.userId, l.action, l.entityType, l.changes.rows])).toEqual([
      ['u1', 'DELETE_MANY', 'RefundRule', [{ id: 'r1', scopeType: 'ALL', adminFeeValue: 50 }]],
      ['u1', 'CREATE_MANY', 'WalletRule', [{ kind: 'MIN_TOPUP', minAmount: 0 }]],
    ])
  })
  it('an instructor\'s rate in a place: the log says how much it was and how much it is now (S2720)', async () => {
    const c = client([{ id: 'p1', teacherId: 't1', campusId: 'a', perSessionAmount: 100 }])
    await c.run('TeacherPlacePay', 'deleteMany', {}, { count: 1 })
    await c.run('TeacherPlacePay', 'createMany', { data: [{ teacherId: 't1', campusId: 'a', perSessionAmount: 300 }] }, { count: 1 })
    expect(c.logs.map((l) => (l.changes.rows as { perSessionAmount: number }[])[0].perSessionAmount)).toEqual([100, 300])
  })
  it('an enrolment code itself is never readable from the log, and a picture is left out', async () => {
    const c = client([])
    await c.run('EnrolmentCode', 'create', { data: {} }, { id: 'e1', code: 'FREE-100', value: 100 })
    expect(c.logs[0].changes.after).toEqual({ id: 'e1', value: 100 })
    expect(sanitize({ id: 'p', photo: new Uint8Array([1, 2]) })).toEqual({ id: 'p' })
  })
  it('the tables found without a trace are in the list, each with an Arabic name', () => {
    for (const m of ['WalletRule', 'RefundRule', 'BookingRule', 'FeePolicy', 'TeacherPenaltyPolicy', 'PlacePrice', 'OneToOnePrice', 'EventPrice', 'StudentFeeCharge', 'InvoiceInstallment', 'WalletWithdrawal', 'EnrolmentCode', 'CourseUnlock', 'PackageTemplate', 'PackageOffer', 'PartnerAddonOrder', 'UserPlaceAccess', 'UserGroupAccess', 'Admin', 'GuardianInvite', 'PickupPerson', 'TeacherAbsence', 'SubstituteAssignment']) {
      expect(AUDITED_MODELS.has(m), m).toBe(true)
      expect(AUDIT_TYPE_AR[m], m).toBeTruthy()
    }
  })
  it('exports of people and a change of who gave a session are written down', () => {
    for (const f of ['teachers', 'staff']) expect(readFileSync(`app/api/exports/${f}/route.ts`, 'utf8')).toContain("logSensitive(session.user.id, 'EXPORT'")
    expect(readFileSync('app/api/groups/[id]/session-teacher/route.ts', 'utf8')).toContain("entityType: 'SessionTeacher'")
  })
})
