/** Security night 25/12, part 2: the album, the incident log and the schools board of the same night. */
import { readFileSync, readdirSync } from 'fs'
import { describe, expect, it, vi } from 'vitest'

const crm = vi.hoisted((): { rows: unknown[]; moved: unknown[] } => ({ rows: [], moved: [] }))

vi.mock('@/lib/prisma', () => {
  const none = () => Promise.resolve([])
  const table = { findMany: none, findUnique: async () => null, count: async () => 1, groupBy: none }
  return { prisma: new Proxy({ crmContact: { ...table, findMany: async () => crm.rows, updateMany: async (a: unknown) => { crm.moved.push(a); return { count: 1 } } } } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? table }) }
})
vi.mock('@/lib/settings/app-settings', () => ({ getSetting: async (_k: string, d: unknown) => d, setSetting: async () => undefined }))
vi.mock('@/lib/places/server', () => ({ loadPlaces: async (u: { role: string }) => ({ all: u.role === 'ADMIN', campusIds: ['A'], groupIds: [], primary: 'A' }), visibleUserIds: async () => null, forgetAllPlaces: () => undefined }))
vi.mock('@/lib/contacts/contact-log', () => ({ staffNames: async () => new Map() }))
vi.mock('@/lib/db/named-lock', () => ({ withNamedLock: async (_n: string, fn: () => unknown) => fn() })) // one person at a time: needs a real database
vi.mock('@/lib/session-marks/engine', () => ({ placeMarks: async () => null }))

import { markTeacherAttendanceSchema } from '@/lib/validation/teacher'
import { AUDITED_MODELS } from '@/lib/audit/auto'
import { PAY_ENTITIES, hideInChanges } from '@/lib/sensitive/audit-view'
import { fileInFolder, photoSchema } from '@/lib/albums/rules'
import { actSchema, reportSchema } from '@/lib/incidents/rules'
import { codesFor, deskSchema, saveDesk, seesPartnerFile } from '@/lib/schools/board'

const media = { publicId: 'x/y/z', resourceType: 'image' as const, bytes: 10 }

describe('session album', () => {
  it('takes only a file of its own session folder', () => {
    const f = 'tn/albums/g1/2026-12-24'
    expect(fileInFolder(`${f}/abc_12-Z`, f)).toBe(true)
    for (const bad of [`${f}/../../g2/2026-12-24/abc`, `${f}/%2e%2e/x`, `${f}/sub/abc`, `${f}/`, 'tn/albums/g2/2026-12-24/abc', `${f}x/abc`]) expect(fileInFolder(bad, f)).toBe(false)
  })
})

describe('days that do not exist are refused, not «error 500»', () => {
  it('photo, incident, follow-up, school', () => {
    for (const d of ['2026-02-31', '2026-13-45', '2026-00-10']) {
      expect(photoSchema.safeParse({ date: d, media, noFaces: true, allTagged: true }).success).toBe(false)
      expect(reportSchema.safeParse({ kind: 'INJURY', campusId: 'A', date: d, time: '10:00', text: 'fell down' }).success).toBe(false)
      expect(actSchema.safeParse({ action: 'FOLLOW', date: d }).success).toBe(false)
      expect(deskSchema.safeParse({ quietUntil: d }).success).toBe(false)
    }
    expect(photoSchema.safeParse({ date: '2026-12-24', media, noFaces: true, allTagged: true }).success).toBe(true)
  })
})

describe('schools board', () => {
  const codes = [{ kind: 'FREE' }, { kind: 'PREPAID' }, { kind: 'PERCENT' }, { kind: 'AMOUNT' }]
  it('free and prepaid codes only for whoever may open the codes page', () => {
    expect(codesFor('MARKETING', codes).map((c) => c.kind)).toEqual(['PERCENT', 'AMOUNT'])
    for (const r of ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY']) expect(codesFor(r, codes)).toHaveLength(4)
  })
  it('the partner’s own file: its readers and the person in charge of it', () => {
    const partner = { accountManagerId: 'm1' }
    expect(seesPartnerFile({ id: 'x', role: 'ADMIN' }, partner)).toBe(true)
    expect(seesPartnerFile({ id: 'm1', role: 'MARKETING' }, partner)).toBe(true)
    for (const role of ['SECRETARY', 'MARKETING', 'BRANCH_MANAGER']) expect(seesPartnerFile({ id: 'x', role }, partner)).toBe(false)
  })
  const file = (id: string, campusId: string | null, ownerId: string | null = null) => ({ id, name: 'Mona', orgName: 'Nile School', phone: '0100', email: null, campusId, ownerId, status: 'OPEN', firstContactAt: null, lastContactAt: null, partnerId: null, createdAt: new Date() })
  it('a branch manager never moves another branch’s file of the same school', async () => {
    crm.rows = [file('a', 'A'), file('b', 'B')]; crm.moved = []
    await expect(saveDesk({ id: 'u', role: 'BRANCH_MANAGER' }, 'c_a', { campusId: 'A' })).rejects.toThrow('Another branch')
    expect(crm.moved).toHaveLength(0)
    await saveDesk({ id: 'boss', role: 'ADMIN' }, 'c_a', { campusId: 'A' })
    expect(crm.moved).toHaveLength(1)
  })
  it('his own files and files with no branch still move', async () => {
    crm.rows = [file('a', 'A'), file('b', null)]; crm.moved = []
    await saveDesk({ id: 'u', role: 'BRANCH_MANAGER' }, 'c_a', { campusId: 'A' })
    expect(crm.moved).toHaveLength(1)
  })
})

/** 31 February was saved as 3 March (an instructor's attendance), 2026-13-45 stood on a certificate. One check for the whole system. */
describe('a day must exist everywhere', () => {
  it('no date field checks only the shape', () => {
    const loose: string[] = []
    const walk = (d: string) => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) walk(p); else if (/\.ts$/.test(f.name) && /\.regex\(\s*\/\^\\d\{4\}-(\\d\{2\}|\(0\[1-9\]\|1\[0-2\]\))-[^/]*\$\//.test(readFileSync(p, 'utf8'))) loose.push(p) } }
    walk('app/api'); walk('lib')
    expect(loose).toEqual([])
  })
  it('an instructor’s attendance', () => {
    expect(markTeacherAttendanceSchema.safeParse({ date: '2026-02-31', status: 'PRESENT' }).success).toBe(false)
    expect(markTeacherAttendanceSchema.safeParse({ date: '2026-02-28', status: 'PRESENT' }).success).toBe(true)
  })
})

/** An instructor's rate in a group or a place is money: who changed it is kept, and whoever may not see money reads the row without it. */
describe('instructor pay in the change log', () => {
  it('is recorded and its amounts are hidden', () => {
    for (const m of ['SubjectOffering', 'TeacherPlacePay', 'TeacherPayAdjustment']) expect(AUDITED_MODELS.has(m)).toBe(true)
    const row = { teacherId: ['a', 'b'], overridePerSessionAmount: [100, 300], overrideOneToOnePerSession: [1, 2], overridePercentOfStudentPayment: [10, 20], fixedAmount: 5, perSessionAmount: 6, onlinePercent: 7, oneToOnePerSession: 8 }
    expect(hideInChanges(row, { medical: true, phones: true, money: true })).toEqual({ teacherId: ['a', 'b'] })
    expect(hideInChanges(row, { medical: false, phones: false, money: false })).toEqual(row)
  })
})
describe('a branch manager and the salaries', () => {
  it('reads no pay in the change log; nothing else is lost', () => {
    expect(PAY_ENTITIES).toContain('SalarySlip')
    const row = { netSalary: 1000, basicSalary: [1, 2], defaultPerSessionAmount: [100, 120], firstName: ['a', 'b'], totalAmount: [5, 6] }
    expect(hideInChanges(row, { medical: false, phones: false, money: false, pay: true })).toEqual({ firstName: ['a', 'b'], totalAmount: [5, 6] })
  })
  it('the rate kept when an instructor leaves a group (S2581) is hidden too, and the line has an Arabic name', () => {
    const left = { teacherId: 'a', newTeacherId: 'b', rule: { overrideFixedAmount: 1, overridePercentOfStudentPayment: 2, overridePerSessionAmount: 3, overrideOnlineFixedAmount: 4, overrideOnlinePercent: 5, overrideOnlinePerSessionAmount: 6, overrideOneToOnePerSession: 7 } }
    expect(hideInChanges(left, { medical: false, phones: false, money: false, pay: true })).toEqual({ teacherId: 'a', newTeacherId: 'b', rule: {} })
    expect(readFileSync('lib/audit/labels.ts', 'utf8')).toContain("INSTRUCTOR_LEFT_GROUP: ['Instructor left the group', 'مدرب ساب الجروب'")
  })
  it('both change-log routes ask for salaries:read', () => {
    for (const f of ['app/api/audit-log/route.ts', 'app/api/audit-logs/route.ts']) { const s = readFileSync(f, 'utf8'); expect(s).toContain("'salaries', 'read'"); expect(s).toContain('in: PAY_ENTITIES'); expect(s).toContain('hideInChanges(') }
  })
})
