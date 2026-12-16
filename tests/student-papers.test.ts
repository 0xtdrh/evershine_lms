import { describe, it, expect } from 'vitest'
import { checkPaper, defaultFamilyVisible, PAPER_MAX_BYTES, ISSUED_MAX_BYTES } from '@/lib/student-papers/rules'

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])

describe('RL06 / NG25 student papers rules', () => {
  it('the signed contract is shown to the family by default, anything else is hidden', () => {
    expect(defaultFamilyVisible('SIGNED_CONTRACT')).toBe(true)
    expect(defaultFamilyVisible('ISSUED')).toBe(false)
    expect(defaultFamilyVisible('OTHER')).toBe(false)
  })
  it('accepts a real PDF / photo and gives a name when none is written', () => {
    const c = checkPaper({ kind: 'SIGNED_CONTRACT', mime: 'application/pdf', fileName: 'scan.pdf', bytes: pdf })
    expect(c).toMatchObject({ ok: true, kind: 'SIGNED_CONTRACT', title: 'العقد الممضي', fileName: 'scan.pdf' })
    expect(checkPaper({ kind: 'OTHER', mime: 'image/png', title: '  عقد   آدم  ', bytes: png })).toMatchObject({ ok: true, title: 'عقد آدم', fileName: 'paper.jpg' })
  })
  it('refuses a wrong kind, a wrong type, a renamed file, an empty file', () => {
    expect(checkPaper({ kind: 'X', mime: 'application/pdf', bytes: pdf })).toMatchObject({ ok: false, code: 'BAD_KIND' })
    expect(checkPaper({ kind: 'OTHER', mime: 'text/html', bytes: pdf })).toMatchObject({ ok: false, code: 'BAD_TYPE' })
    expect(checkPaper({ kind: 'OTHER', mime: 'image/png', bytes: pdf })).toMatchObject({ ok: false, code: 'BAD_FILE' })
    expect(checkPaper({ kind: 'OTHER', mime: 'application/pdf', bytes: new Uint8Array() })).toMatchObject({ ok: false, code: 'EMPTY' })
  })
  it('a scan must be under 3 MB, a made document under 8 MB', () => {
    const big = new Uint8Array(PAPER_MAX_BYTES + 1); big.set(pdf)
    expect(checkPaper({ kind: 'SIGNED_CONTRACT', mime: 'application/pdf', bytes: big })).toMatchObject({ ok: false, code: 'TOO_BIG' })
    expect(checkPaper({ kind: 'ISSUED', mime: 'application/pdf', bytes: big })).toMatchObject({ ok: true })
    const huge = new Uint8Array(ISSUED_MAX_BYTES + 1); huge.set(pdf)
    expect(checkPaper({ kind: 'ISSUED', mime: 'application/pdf', bytes: huge })).toMatchObject({ ok: false, code: 'TOO_BIG' })
  })
  it('strips path and control characters from the file name', () => {
    expect(checkPaper({ kind: 'OTHER', mime: 'application/pdf', fileName: '../../a<b>.pdf', bytes: pdf })).toMatchObject({ ok: true, fileName: '....ab.pdf' })
  })
})
