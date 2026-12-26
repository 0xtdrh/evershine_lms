/** S2765: the prints catalogue, who signs, the check sheet. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canCustomise, checksOf, checkState, cleanPrints, PAPER_SET, PAPERS, paperOf } from '@/lib/prints/rules'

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
  it('S2794: each paper is made to measure; a paper signed by hand takes only a line of text', () => {
    const B = { ...S, id: 'sdef456' }, on = { ...PAPER_SET, signer: S.id, stamp: true, noteAr: 'شكرًا' }
    const v = cleanPrints({ signers: [S, B], stampId: 'stamp123', papers: { receipt: { ...on, signer: null, size: 'S' }, booking: { ...on, signer2: S.id }, refund: { ...on, signer: 'gone123', signer2: B.id }, cashDay: on, topup: PAPER_SET, certificate: on } })
    expect(v.papers.receipt).toMatchObject({ signer: null, stamp: true, size: 'S' })
    expect(v.papers.booking).toMatchObject({ signer: S.id, signer2: null })
    expect(v.papers.refund).toMatchObject({ signer: B.id, signer2: null })
    expect(v.papers.cashDay).toMatchObject({ signer: null, stamp: false, noteAr: 'شكرًا' })
    expect(Object.keys(v.papers).sort()).toEqual(['booking', 'cashDay', 'receipt', 'refund'])
    expect(cleanPrints({ signers: [S], stampId: null, papers: { receipt: { signer: S.id, stamp: false } } }).papers.receipt.size).toBe('M') // saved before S2794
  })
  it('S2794: every paper that can be customised prints its foot, and a designer link opens a real page', () => {
    const files = readdirSync('app', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('page.tsx')).map((f) => readFileSync(`app/${f}`, 'utf8')).join('')
    for (const p of PAPERS) { if (canCustomise(p)) expect(files, p.key).toContain(`paper="${p.key}"`); if (p.design) expect(existsSync(`app${p.design}/page.tsx`), p.key).toBe(true) }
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
