/** Security night 25/12: every hole proved that night has a test here (or in section P24h of the e2e) that fails if it returns. */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { mockAuth, prisma } = vi.hoisted(() => {
  const prisma = {
    feePolicy: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
    teacher: { findMany: vi.fn() },
    campus: { findFirst: vi.fn() },
    academicYear: { findFirst: vi.fn() },
    student: { create: vi.fn(), count: vi.fn() },
    user: { findMany: vi.fn() },
    $transaction: vi.fn(async (f: (tx: unknown) => unknown): Promise<unknown> => f(prisma)),
  }
  return { mockAuth: vi.fn(), prisma }
})
vi.mock('@/lib/auth', () => ({ auth: mockAuth }))
vi.mock('@/lib/prisma', () => ({ prisma }))
vi.mock('@/lib/places/server', () => import('./helpers/places-mock'))

import { hideInChanges } from '@/lib/sensitive/audit-view'
import { auditActorIds } from '@/lib/audit/visible'
import { POST as addPolicy } from '../app/api/fee-penalties/route'
import { PATCH as editPolicy } from '../app/api/fee-penalties/[id]/route'
import { importStudentsBulk } from '@/lib/students/bulk-import'

const A = 'cmtne7xaa0001qytb5qpv9aaa', B = 'cmtne7xbb0001qytb5qpv9bbb'
const as = (role: string, campusId: string | null) => mockAuth.mockResolvedValue({ user: { id: 'u1', role, campusId } })
const json = (b: unknown) => new NextRequest('http://localhost/api/x', { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } })
const policy = (campusId: string | null) => ({ campusId, penaltyType: 'FIXED', penaltyValue: 1 })
const src = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n')

beforeEach(() => vi.clearAllMocks())

describe('the change log hides what the student page hides', () => {
  const row = { create: { firstName: 'Ali', medicalNotes: 'asthma', fatherPhoneNumber: '01012345678', totalFeeAmount: 900, nested: [{ emergencyContact: '01099999999' }] }, phoneNumber: ['01011111111', '01022222222'] }
  it('masks medical notes and phones at any depth and drops money', () => {
    const out = JSON.stringify(hideInChanges(row, { medical: true, phones: true, money: true }))
    for (const secret of ['asthma', '01012345678', '01099999999', '01011111111', '01022222222', '900']) expect(out).not.toContain(secret)
    expect(out).toContain('Ali')
  })
  it('a manager reads the row as it is', () => expect(hideInChanges(row, { medical: false, phones: false, money: false })).toEqual(row))
  it('a mobile under another name or inside a text is hidden too, an id stays (S2635)', () => {
    const linked = { guardianLinked: '01012345678', guardianUnlinked: 'cmy2g0y8v005170wnwzsh4bad', reason: 'call 01012345678 first', list: ['+201012345678'] }
    const out = hideInChanges(linked, { medical: true, phones: true, money: true }) as typeof linked
    expect(JSON.stringify(out)).not.toContain('12345')
    expect(out.guardianUnlinked).toBe(linked.guardianUnlinked)
    expect(hideInChanges(linked, { medical: false, phones: false, money: false })).toEqual(linked)
  })
  it('the student timeline passes through it', () => expect(src('app/api/students/[id]/timeline/route.ts')).toContain('hideInChanges('))
})

describe('the change log of a branch', () => {
  it('leaves out the owner and everybody who also works outside the branch', async () => {
    as('BRANCH_MANAGER', A)
    prisma.user.findMany.mockResolvedValue([{ id: 'u1' }])
    expect(await auditActorIds({ id: 'u1', role: 'BRANCH_MANAGER' })).toEqual(['u1'])
    const where = JSON.stringify(prisma.user.findMany.mock.calls[0][0].where)
    expect(where).toContain('"role":{"not":"SUPER_ADMIN"}')
    expect(where).toContain('"allLocations":false')
  })
  it('every place = no limit', async () => { as('SUPER_ADMIN', null); expect(await auditActorIds({ id: 'u1', role: 'SUPER_ADMIN' })).toBeNull() })
  it('both log routes use it', () => { for (const f of ['app/api/audit-log/route.ts', 'app/api/audit-logs/route.ts']) expect(src(f)).toContain('auditActorIds(') })
})

describe('lists and exports', () => {
  it('salaries only for who may read salaries', () => expect(src('app/api/exports/teachers/route.ts')).toMatch(/checkPermission\(role, 'salaries', 'read'\) \? \{ salary:/))
  it('the students export hides money, an instructor gets none and the accountant the account only (S2667)', () => { const s = src('app/api/exports/students/route.ts'); expect(s).toContain('withoutFeeFields('); expect(s).toContain("scope === 'NONE'"); expect(s).toContain('accountOnly(') })
  it('the group rules list masks parent phones', () => expect(src('app/api/groups/[id]/rules/route.ts')).toMatch(/phonesHidden\(role\) \? .*maskPhone/))
})

describe('another branch', () => {
  it('a branch accountant cannot set the late fees of another branch or of every branch', async () => {
    as('ACCOUNTANT', A)
    for (const c of [B, null]) expect((await addPolicy(json(policy(c)))).status).toBe(403)
    expect(prisma.feePolicy.create).not.toHaveBeenCalled()
  })
  it('… but still sets those of his own branch', async () => {
    as('ACCOUNTANT', A)
    prisma.feePolicy.findFirst.mockResolvedValue(null)
    prisma.feePolicy.create.mockResolvedValue({ id: 'p1' })
    expect((await addPolicy(json(policy(A)))).status).toBe(201)
  })
  it('… and cannot change or move an existing rule of another branch', async () => {
    as('ACCOUNTANT', A)
    prisma.feePolicy.findUnique.mockResolvedValueOnce({ id: 'p1', campusId: B, batchId: null, isActive: true }).mockResolvedValueOnce({ id: 'p2', campusId: A, batchId: null, isActive: true })
    expect((await editPolicy(json({ graceDays: 365 }), { params: Promise.resolve({ id: 'p1' }) })).status).toBe(403)
    expect((await editPolicy(json({ campusId: B }), { params: Promise.resolve({ id: 'p2' }) })).status).toBe(403)
  })
  it('the students import refuses a row of another branch', async () => {
    prisma.campus.findFirst.mockResolvedValue({ id: B })
    prisma.academicYear.findFirst.mockResolvedValue({ id: 'y1' })
    const r = await importStudentsBulk([{ campusCode: 'SKL' }] as never, 'u1', { all: false, campusIds: [A], groupIds: [], primary: A })
    expect(r).toMatchObject({ created: 0, failed: 1 })
    expect(prisma.student.create).not.toHaveBeenCalled()
  })
  it('promotions and the answer of a substitute check the group place', () => {
    const s = src('app/api/promotions/route.ts')
    expect(s.match(/canSeeGroup\(session\.user/g)!.length).toBeGreaterThanOrEqual(2)
    expect(src('app/api/promotions/suggest/route.ts')).toContain('canSeeGroup(session.user')
    expect(src('app/api/substitute-assignments/[id]/respond/route.ts')).toContain('canSeeGroup(session.user')
  })
})

describe('money actions on one invoice wait for each other', () => {
  it('a refund, a cancelled payment and a discount lock the invoice before they read it', () => {
    for (const [f, fn] of [['lib/refunds/engine.ts', 'approveRefund'], ['lib/payments/void.ts', 'approveVoid'], ['lib/discounts/engine.ts', 'reapplyDiscountsToInvoice']]) {
      const body = src(f).split(`export async function ${fn}`)[1].split('\nexport ')[0]
      const tx = body.slice(body.indexOf('retryTx(async (tx) => {'))
      expect(tx.indexOf('lockInvoice(tx')).toBeGreaterThan(0)
      expect(tx.indexOf('lockInvoice(tx'), f).toBeLessThan(tx.search(/tx\.\w+\.find|problemOf\(/))
    }
  })
  it('an edit / cancel / delete is refused when the money changed; a payment is refused when the invoice was edited', () => {
    expect(src('app/api/fees/[id]/route.ts').match(/lockUnchangedInvoice\(tx/g)).toHaveLength(2)
    expect(src('app/api/accountant/fees/invoices/[invoiceId]/route.ts')).toContain('lockUnchangedInvoice(tx')
    expect(src('lib/fees/record-payment.ts')).toMatch(/totalAmount: invoice\.totalAmount, status: \{ notIn: \['CANCELLED', 'PAID'\] \}/)
  })
  it('a payment on an invoice deleted at the same moment is refused with a message, not a 500 (S2719)', () => {
    expect(src('lib/fees/record-payment.ts')).toMatch(/'P2003' && !\(await prisma\.feeInvoice\.count\([^\n]+\n\s+return \{ ok: false, code: 'CHANGED'/)
  })
  it('no file cancels an invoice without looking at the money again', () => {
    const files: string[] = []
    const walk = (d: string) => { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) walk(f); else if (/\.tsx?$/.test(n)) files.push(f) } }
    walk('lib'); walk('app/api')
    const bad = files.filter((f) => /feeInvoice\.update\(\{ where: \{ id: [\w.]+ \}, data: \{ status: 'CANCELLED'/.test(src(f)))
    expect(bad).toEqual([])
    expect(src('lib/events/engine.ts').split('export async function undoInvoice')[1].split('\n}')[0]).toMatch(/updateMany\(\{ where: \{ id: inv\.id, paidAmount: inv\.paidAmount \}/)
  })
})

describe('the older «add to a group» routes', () => {
  it('respect the seats and a finished group', () => {
    for (const f of ['app/api/student-enrollments/route.ts', 'app/api/students/[id]/enrollments/route.ts']) expect(src(f)).toContain('enrollIfRoom(')
    expect(src('lib/groups/direct-enroll.ts')).toContain('withSeatLock(')
  })
})

describe('a partner person of one branch', () => {
  it('collects and reads the invoices of the classes he may see only', () => {
    const s = src('lib/partner-portal/ops.ts')
    for (const fn of ['portalCollect', 'noteCollection']) expect(s.split(`export async function ${fn}(`)[1].split('\n}')[0], fn).toContain('myCollectScope(ctx)')
    expect(s.split('async function myCollectScope(')[1].split('\n}')[0]).toContain('viewerGroups(ctx)')
    expect(s.split('export async function solveIssue(')[1].split('\n}')[0]).toContain('placeOrAllWhere(ctx)')
  })
  it('a manager of one branch does not manage the accounts of the whole partner', async () => {
    const { managesPeople } = await import('@/lib/partner-portal/rules')
    expect([managesPeople('MANAGER'), managesPeople('MANAGER', null), managesPeople('MANAGER', ['c1']), managesPeople('COORDINATOR')]).toEqual([true, true, false, false])
    for (const f of ['app/api/partner-portal/people/route.ts', 'app/api/partner-portal/people/[id]/route.ts']) expect(src(f)).toContain('managesPeople(ctx.role, ctx.places)')
  })
})

describe('small ones', () => {
  it('one decision per payment receipt: approve and reject together = one of them', () => {
    const s = src('app/api/fees/[id]/verify/route.ts')
    expect(s).toContain("onlyIf: { proofStatus: 'PENDING' }")
    expect(s).toMatch(/updateMany\(\{\s+where: \{ id: invoiceId, proofStatus: 'PENDING' \}/)
    expect(src('lib/fees/record-payment.ts')).toContain('...input.onlyIf })')
  })
  it('the loser of two referral links at one moment does not leave a second welcome discount', () => {
    const catchPart = src('lib/referrals/engine.ts').split('ref = await prisma.referral.create(')[1].split('throw err')[0]
    expect(catchPart).toMatch(/discountAssignment\.deleteMany\(\{ where: \{ id: welcomeAssignmentId \} \}\)/)
  })
  it('a note that starts with = is text in the exported file, not a formula', async () => {
    const { csvCell } = await import('@/lib/training/notes')
    expect(csvCell('=HYPERLINK(1)')).toBe("'=HYPERLINK(1)")
  })
  it('no route trusts the first address the visitor writes himself (x-forwarded-for)', () => {
    const files: string[] = []
    const walk = (d: string) => { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) walk(f); else if (/\.tsx?$/.test(n)) files.push(f) } }
    walk('lib'); walk('app/api')
    expect(files.filter((f) => /x-forwarded-for'\)\??\.split\(','\)\[0\]/.test(src(f)))).toEqual([])
  })
  it('changing the password counts the wrong tries', () => expect(src('app/api/users/change-password/route.ts')).toMatch(/await rateLimit\(/))
  it('no salary slip is asked about a person it has no relation to (the expense ledger broke for branch accountants)', () => {
    expect(src('app/api/accountant/reports/expense-ledger/route.ts')).toContain('employeeId: { in: await staffUserIdsOf(targetCampusId) }')
  })
})
