import { describe, expect, it } from 'vitest'
import { parseQuery } from '@/lib/search/rules'

describe('search everything: what a typed text is (S323)', () => {
  it('too short = nothing', () => {
    expect(parseQuery(' a ')).toBeNull()
  })
  it('a name', () => {
    expect(parseQuery('  يوسف   أحمد ')).toEqual({ text: 'يوسف أحمد', kind: 'TEXT' })
  })
  it('a mobile in Arabic digits, without the 0, with +20', () => {
    expect(parseQuery('٠١٠١٢٣٤٥٦٧٨')).toMatchObject({ kind: 'PHONE', phone: '01012345678' })
    expect(parseQuery('1012345678')).toMatchObject({ kind: 'PHONE', phone: '01012345678' })
    expect(parseQuery('+20 101 234 5678')).toMatchObject({ kind: 'PHONE', phone: '01012345678' })
  })
  it('an invoice / receipt number', () => {
    expect(parseQuery('tn-inv-2026-00012')).toEqual({ text: 'tn-inv-2026-00012', kind: 'DOC', doc: 'TN-INV-2026-00012' })
  })
})
