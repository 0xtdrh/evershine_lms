import { describe, it, expect } from 'vitest'
import { cleanCertSettings } from '@/lib/certificates/settings'
import { resolvePolicy, cleanRules, DEFAULT_POLICY } from '@/lib/certificates/policy'
import { linkedInAddUrl } from '@/lib/certificates/linkedin'
import { validUntilOf, staffTitle, dueYears } from '@/lib/certificates/staff-certs'
import { staffPublicView } from '@/lib/certificates/rules'

describe('certificates batch 6 (owner 11/12)', () => {
  it('settings: defaults + clamps', () => {
    const s = cleanCertSettings({})
    expect(s.parentPrintMax).toBe(3)
    expect(s.staffValidityMonths.QUALIFICATION).toBe(24)
    expect(s.staffValidityMonths.TRAINING).toBe(0)
    const t = cleanCertSettings({ parentPrintMax: -5, staffValidityMonths: { QUALIFICATION: 'x' } })
    expect(t.parentPrintMax).toBeGreaterThanOrEqual(0)
    expect(typeof t.staffValidityMonths.QUALIFICATION).toBe('number')
  })
  it('parent print: closed by default, a scope can open it', () => {
    expect(DEFAULT_POLICY.print).toBe('DENY')
    expect(resolvePolicy([], {}).print).toBe('DENY')
    const rules = cleanRules([{ scope: 'COMPANY', scopeId: null, print: 'ALLOW' }, { scope: 'LEVEL', scopeId: 'L1', print: 'DENY' }])
    expect(resolvePolicy(rules, {}).print).toBe('ALLOW')
    expect(resolvePolicy(rules, { levelId: 'L1' } as never).print).toBe('DENY')
  })
  it('LinkedIn link carries the number and proof', () => {
    const u = linkedInAddUrl({ title: 'Robotics L1', number: 'TN-CERT-2026-00001', issuedDate: '2026-12-11', proofUrl: 'https://x/verify/TN-CERT-2026-00001?c=ab' })
    expect(u).toContain('linkedin.com')
    expect(decodeURIComponent(u)).toContain('TN-CERT-2026-00001')
  })
  it('validity months (0 = forever, short month end)', () => {
    expect(validUntilOf('2026-12-11', 0)).toBeNull()
    expect(validUntilOf('2026-12-11', 24)).toBe('2028-12-11')
    expect(validUntilOf('2026-01-31', 1)).toBe('2026-02-28')
  })
  it('titles + years of service', () => {
    expect(staffTitle('QUALIFICATION', { scopeName: 'Arduino' })).toContain('مدرّب معتمد من TechNova')
    expect(dueYears('2024-12-11', '2026-12-10')).toBe(1)
    expect(dueYears('2024-12-11', '2026-12-11')).toBe(2)
    expect(dueYears('2027-01-01', '2026-12-11')).toBe(0)
  })
  it('public view of an instructor certificate: no details without the code, expired by date', () => {
    const c = { certificateNumber: 'TN-CERT-2026-00009', verifyCode: 'ABCD1234', title: 't', kind: 'QUALIFICATION', issuedOn: '2024-01-01', validUntil: '2026-01-01', status: 'VALID', name: 'Ali', scopeName: null }
    const a = staffPublicView(c, null, '2025-06-01')
    expect(a.detailed).toBe(false); expect(a.valid).toBe(true); expect(a.studentName).toBeUndefined()
    const b = staffPublicView(c, 'ABCD1234', '2026-02-01')
    expect(b.state).toBe('EXPIRED'); expect(b.detailed).toBe(true); expect(b.holder).toBe('STAFF')
  })
})
