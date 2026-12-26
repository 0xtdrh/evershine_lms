import { describe, expect, it } from 'vitest'
import { allowsCampus, wholeCampus, resolvePlaces } from '@/lib/places/rules'
import { holdExpired } from '@/lib/bookings/rules'

describe('hunt 18/12', () => {
  it('an instructor is allowed his branch for groups but never the WHOLE branch', () => {
    const t = resolvePlaces({ role: 'TEACHER', allLocations: false, primary: 'c1', extra: [], groups: [], teacherGroups: ['g1'] })
    expect(allowsCampus(t, 'c1')).toBe(true)
    expect(wholeCampus(t, 'c1')).toBe(false)
    const bm = resolvePlaces({ role: 'BRANCH_MANAGER', allLocations: false, primary: 'c1', extra: [], groups: [] })
    expect(wholeCampus(bm, 'c1')).toBe(true)
    expect(wholeCampus(bm, 'c2')).toBe(false)
  })
  it('a receipt / open online payment (sent as PENDING) keeps a held seat', () => {
    const past = new Date(Date.now() - 60_000)
    expect(holdExpired(past, { totalAmount: 500, paidAmount: 0, status: 'ISSUED', proofStatus: 'PENDING' }, new Date())).toBe(false)
    expect(holdExpired(past, { totalAmount: 500, paidAmount: 0, status: 'ISSUED', proofStatus: null }, new Date())).toBe(true)
  })
})

import { passwordProblem, isCommonPassword } from '@/lib/security/password-policy'
describe('S1320 easy passwords', () => {
  it('refuses the passwords people guess first, for parents too', () => {
    for (const p of ['12345678', '87654321', '11223344', '12341234', 'password1', 'abcdefgh', 'qwerty123']) expect(isCommonPassword(p), p).toBe(true)
    expect(passwordProblem('GUARDIAN', '12345678')).not.toBeNull()
    expect(passwordProblem('GUARDIAN', 'Nova2026pass')).toBeNull()
    expect(passwordProblem('GUARDIAN', 'KidPass2026')).toBeNull()
    expect(passwordProblem('TEACHER', 'E2eTch12345')).toBeNull()
  })
})

import { flatWhere } from '@/lib/month-close/guard'
import { GUARDED } from '@/lib/month-close/rules'
describe('S1316 attendance in month close', () => {
  it('attendance and session logs are guarded; a compound unique key is spread for the guard read', () => {
    expect(GUARDED.EnrollmentAttendanceRecord.dates).toEqual(['attendanceDate'])
    expect(GUARDED.GroupSessionLog.dates).toEqual(['sessionDate'])
    const d = new Date('2026-11-03T00:00:00Z')
    expect(flatWhere({ studentEnrollmentId_attendanceDate: { studentEnrollmentId: 'e1', attendanceDate: d } })).toEqual({ studentEnrollmentId: 'e1', attendanceDate: d })
    expect(flatWhere({ id: 'x', status: { in: ['A'] } })).toEqual({ id: 'x', status: { in: ['A'] } })
  })
})

import { paidEnough } from '@/lib/groups/policy'
import { invoicePaid } from '@/lib/bookings/rules'
describe('refunded money does not count as paid', () => {
  it('a fully refunded invoice is not paid; a part refund leaves a part payment', () => {
    expect(paidEnough({ totalAmount: 1000, paidAmount: 1000, refundedAmount: 1000, status: 'PAID' }, true, null)).toBe(false)
    expect(paidEnough({ totalAmount: 1000, paidAmount: 1000, refundedAmount: 400, status: 'PAID' }, false, null)).toBe(false)
    expect(paidEnough({ totalAmount: 1000, paidAmount: 1000, refundedAmount: 400, status: 'PAID' }, true, 50)).toBe(true)
    expect(paidEnough({ totalAmount: 1000, paidAmount: 1000, status: 'PAID' }, false, null)).toBe(true)
    expect(invoicePaid({ totalAmount: 500, paidAmount: 500, refundedAmount: 500, status: 'PAID' })).toBe(false)
    expect(invoicePaid({ totalAmount: 0, paidAmount: 0, status: 'PAID' })).toBe(true)
  })
})

import { periodKey } from '@/lib/fees-extra/rules'
describe('S1327 Cairo month for monthly fees', () => {
  it('00:30 Cairo on 1 January is already the new month and year', () => {
    const at = new Date('2026-12-31T22:30:00Z') // = 1 Jan 2027 00:30 in Cairo
    expect(periodKey('MONTHLY', { date: at })).toBe('2027-01')
    expect(periodKey('YEARLY', { date: at })).toBe('Y:2027')
    expect(periodKey('MONTHLY', { date: new Date('2026-12-15T10:00:00Z') })).toBe('2026-12')
  })
})

import { localizeMessage } from '@/lib/i18n/api-messages'
describe('ZG03: «EN · AR» with an Arabic name inside the English side', () => {
  it('shows one language only', () => {
    const m = 'This level is not in the programme «حصص الروبوتكس جوّه اليوم» · المستوى ده مش في برنامج «حصص الروبوتكس جوّه اليوم»'
    expect(localizeMessage(m, 'ar')).toBe('المستوى ده مش في برنامج «حصص الروبوتكس جوّه اليوم»')
    expect(localizeMessage(m, 'en')).toBe('This level is not in the programme «حصص الروبوتكس جوّه اليوم»')
  })
})

import { readFileSync } from 'node:fs'
describe('ZG07: search keeps the place limit on groups', () => {
  it('the place filter is not overwritten by the words AND', () => {
    const src = readFileSync('lib/search/engine.ts', 'utf8')
    expect(src).not.toMatch(/\.\.\.groupWhere\(places\),\s*AND:/)
    expect(src).toMatch(/AND: \[groupWhere\(places\), \.\.\.words\.map/)
  })
})

describe('ZG11: an old certificate design gets the «in cooperation with» line', () => {
  it('adds it once, keeps a placed one', async () => {
    const { withPartnerLine, designOf } = await import('@/lib/certificates/templates')
    expect(withPartnerLine([]).map((i) => i.key)).toEqual(['partnerLine'])
    const placed = [{ key: 'partnerLine', x: 10, y: 10, size: 2, color: '#000000', align: 'center', bold: false }] as never
    expect(withPartnerLine(placed)).toBe(placed)
    const d = designOf({ backgroundUrl: '', fieldLayout: [], widthPx: 1000, heightPx: 700, design: null } as never)
    expect(d.front.layout.some((i) => i.key === 'partnerLine')).toBe(true)
  })
})

describe('S1333 / S1340 / S1339 (owner 18/12)', () => {
  const read = (p: string) => require('node:fs').readFileSync(p, 'utf8') as string
  it('the tab title never says Academy', () => {
    expect(read('app/layout.tsx')).not.toMatch(/Academy/)
    expect(read('app/layout.tsx')).toContain('template: "%s | TechNova"')
  })
  it('an automatic statement at 0 EGP is held by the daily job, not sent', () => {
    const s = read('lib/partner-portal/money.ts')
    expect(s).toContain('byJob && Number(s.periodBalance) === 0')
    expect((s.match(/await shareOrHold\(/g) ?? []).length).toBe(3) // + events-only partners (events batch 4)
    expect(s).not.toMatch(/if \(settings\.autoShare\) await shareStatement\(r\.value\.id/)
  })
  it('portal help gives a WhatsApp contact', () => {
    expect(read('app/api/partner-portal/help/route.ts')).toContain('contact: await contactOf(')
    expect(read('components/partner-portal/help.tsx')).toContain('data?.contact?.link')
  })
})

describe('S1336: the change log shows names for person fields', () => {
  it('finds ids in person fields only and swaps them for names', async () => {
    const { personValues, withPeople } = await import('@/lib/audit/people')
    const id = 'cmxsz3m8m00381bbvdpnho6kx'
    const c = { changed: { approvedById: [null, id], status: ['DRAFT', 'APPROVED'] }, after: { partnerId: id } }
    expect(personValues(c)).toEqual([id])
    const out = withPeople(c, new Map([[id, 'مها']])) as { changed: Record<string, unknown[]>; after: Record<string, unknown> }
    expect(out.changed.approvedById).toEqual([null, 'مها'])
    expect(out.after.partnerId).toBe(id)
  })
})
