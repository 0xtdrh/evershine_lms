import { describe, expect, it } from 'vitest'
import { readQuery } from '@/lib/reception/rules'

describe('reception search (batch B 5/12)', () => {
  it('reads a card, a card link, a mobile (Arabic digits too), a registration number, else a name', () => {
    expect(readQuery('TN-QR-TN-2026-0001')).toEqual({ kind: 'CARD', value: 'TN-QR-TN-2026-0001' })
    expect(readQuery('https://x.test/card/TN-QR-TN-2026-0002').kind).toBe('CARD')
    expect(readQuery('010 1234 5678')).toEqual({ kind: 'PHONE', value: '01012345678' })
    expect(readQuery('٠١٠١٢٣٤٥٦٧٨')).toEqual({ kind: 'PHONE', value: '01012345678' })
    expect(readQuery('tn/2026/0007')).toEqual({ kind: 'REG', value: 'TN/2026/0007' })
    expect(readQuery('ياسين أحمد')).toEqual({ kind: 'NAME', value: 'ياسين أحمد' })
  })
})
