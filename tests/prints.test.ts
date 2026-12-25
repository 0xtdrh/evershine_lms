/** S2765: the prints catalogue, who signs, the check sheet. */
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checksOf, checkState, cleanPrints, PAPERS, paperOf } from '@/lib/prints/rules'

const S = { id: 'sabc123', nameAr: 'كيرو', nameEn: '', titleAr: '', titleEn: '', imageId: null }
describe('prints', () => {
  it('every paper is listed once and opens a page that exists', () => {
    expect(new Set(PAPERS.map((p) => p.key)).size).toBe(PAPERS.length)
    for (const p of PAPERS) expect(existsSync(`app${p.from}/page.tsx`), p.from).toBe(true)
  })
  it('a paper signed by hand is never signed by the system, and a signer who is gone signs nothing', () => {
    const v = cleanPrints({ signers: [S], stampId: null, papers: { receipt: { signer: S.id, stamp: false }, partnerContract: { signer: S.id, stamp: true }, refund: { signer: 'gone123', stamp: false }, nope: { signer: S.id, stamp: true } } })
    expect(Object.keys(v.papers)).toEqual(['receipt'])
  })
  it('the sheet asks only what fits the paper', () => {
    expect(checksOf(paperOf('receipt')!, false)).toEqual(['LOGO', 'ARABIC', 'CUT'])
    expect(checksOf(paperOf('certificate')!, false)).toContain('QR')
    expect(checksOf(paperOf('receipt')!, true)).toContain('SIGN')
  })
  it('never / wrong / old / fine', () => {
    const c = { at: '2026-12-01', by: 'x', good: [], missing: [], note: '' }
    expect([checkState(undefined, '2026-12-26'), checkState({ ...c, missing: ['CUT'] }, '2026-12-26'), checkState(c, '2027-09-01'), checkState(c, '2026-12-26')]).toEqual(['NEVER', 'BAD', 'OLD', 'OK'])
  })
})
