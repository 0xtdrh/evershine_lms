import { describe, it, expect } from 'vitest'
import {
  certPrefixFor, CERT_NUMBER_RE, normalizeNumber, baseNumber, reissueNumber, makeVerifyCode, normalizeCode, sameCode, verifyUrl,
  publicView, scopeFromOld, scopeKeyOf, canRevoke, canReissue, fullNameOf, CODE_LENGTH,
} from '@/lib/certificates/rules'

const bytes = (seed: number) => (n: number) => Uint8Array.from({ length: n }, (_, i) => (seed * 31 + i * 17) % 256)

describe('9-ب batch 1: certificate rules', () => {
  it('number year = Cairo year (31 Dec 23:30 UTC = 1 Jan in Cairo)', () => {
    expect(certPrefixFor(new Date('2026-12-31T23:30:00Z'))).toBe('TN-CERT-2027-')
    expect(certPrefixFor(new Date('2026-12-31T20:00:00Z'))).toBe('TN-CERT-2026-')
  })
  it('number format + re-issue suffix', () => {
    expect(CERT_NUMBER_RE.test('TN-CERT-2026-00012')).toBe(true)
    expect(CERT_NUMBER_RE.test('TN-CERT-2026-00012-R1')).toBe(true)
    expect(CERT_NUMBER_RE.test('TN-CERT-26-1')).toBe(false)
    expect(normalizeNumber(' tn-cert-2026-00012 ')).toBe('TN-CERT-2026-00012')
    expect(baseNumber('TN-CERT-2026-00012-R2')).toBe('TN-CERT-2026-00012')
    expect(reissueNumber('TN-CERT-2026-00012-R1', 2)).toBe('TN-CERT-2026-00012-R2')
  })
  it('secret code: 8 characters, no look-alikes, compared safely', () => {
    const c = makeVerifyCode(bytes(7))
    expect(c).toHaveLength(CODE_LENGTH)
    expect(/[01OIL]/.test(c)).toBe(false)
    expect(sameCode(c.toLowerCase(), c)).toBe(true)
    expect(sameCode('', c)).toBe(false)
    expect(sameCode(null, null)).toBe(false)
    expect(normalizeCode(' ab-cd 12 ')).toBe('ABCD12')
    expect(verifyUrl('https://x.test/', 'TN-CERT-2026-00001', 'ABCD2345')).toBe('https://x.test/verify/TN-CERT-2026-00001?c=ABCD2345')
  })
  const stored = {
    certificateNumber: 'TN-CERT-2026-00001', title: 'Robotics — Level 1', type: 'COMPLETION', issuedDate: new Date('2026-12-01T10:00:00Z'),
    status: 'VALID', isRevealed: false, verifyCode: 'ABCD2345', fullName: 'Omar Ahmed Mohamed Ali', courseName: 'Robotics', levelName: 'Level 1',
  }
  it('number only → state only (no name, no title); right code → full name', () => {
    const a = publicView(stored, null)
    expect(a).toEqual({ certificateNumber: stored.certificateNumber, state: 'VALID', valid: true, detailed: false })
    const b = publicView(stored, 'abcd2345')
    expect(b.detailed).toBe(true)
    expect(b.studentName).toBe('Omar Ahmed Mohamed Ali')
    expect(publicView(stored, 'WRONG123').detailed).toBe(false)
  })
  it('revoked: never the reason; replaced points to the new number', () => {
    const r = publicView({ ...stored, status: 'REVOKED' }, 'ABCD2345')
    expect(r.state).toBe('REVOKED'); expect(r.valid).toBe(false)
    expect(JSON.stringify(r)).not.toContain('reason')
    const p = publicView({ ...stored, status: 'REVOKED', replacedBy: 'TN-CERT-2026-00001-R1' }, null)
    expect(p.state).toBe('REPLACED'); expect(p.replacedBy).toBe('TN-CERT-2026-00001-R1')
  })
  it('old certificates get their scope from remarks / result', () => {
    expect(scopeFromOld({ remarks: 'TRACK_GRADUATION:t1', levelResultId: null })).toBe('TRACK:t1')
    expect(scopeFromOld({ remarks: 'RECORDED:l1', levelResultId: null })).toBe('RECORDED:l1')
    expect(scopeFromOld({ remarks: 'STAR_MONTH:2026-11:c1', levelResultId: null })).toBe('STAR:2026-11:c1')
    expect(scopeFromOld({ remarks: null, levelResultId: 'r1' })).toBe('RESULT:r1')
    expect(scopeFromOld({ remarks: 'manual', levelResultId: null })).toBeNull()
    expect(scopeKeyOf('STAR', '2026-11', 'c1')).toBe('STAR:2026-11:c1')
  })
  it('revoke / re-issue need a reason; a revoked one cannot be revoked or re-issued', () => {
    expect(canRevoke({ status: 'VALID' }, 'typo')).toMatchObject({ ok: false })
    expect(canRevoke({ status: 'VALID' }, 'wrong result').ok).toBe(true)
    expect(canRevoke({ status: 'REVOKED' }, 'wrong result')).toMatchObject({ ok: false })
    expect(canReissue({ status: 'VALID', reissueNo: 0 }, 'name corrected').ok).toBe(true)
    expect(canReissue({ status: 'REVOKED', reissueNo: 0 }, 'name corrected')).toMatchObject({ ok: false })
  })
  it('full name: English four-part name first, else first + last', () => {
    expect(fullNameOf({ firstName: 'Omar', lastName: 'Ahmed', fullNameEn: ' Omar Ahmed Mohamed Ali ' })).toBe('Omar Ahmed Mohamed Ali')
    expect(fullNameOf({ firstName: 'Omar', lastName: 'Ahmed', fullNameEn: null })).toBe('Omar Ahmed')
  })
})
