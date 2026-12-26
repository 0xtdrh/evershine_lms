import { describe, expect, it } from 'vitest'
import { hasArabicDigits, numberText } from '@/lib/digits'
import { overdueInvoiceWhere } from '@/lib/fees/overdue'

describe('numbers typed with an Arabic keyboard (S2530)', () => {
  it('Arabic and Persian digits become 0-9, the Arabic decimal point becomes a point', () => {
    expect(numberText('٠١٠٠١٢٣٤٥٦٧')).toBe('01001234567')
    expect(numberText('۰۱۰')).toBe('010')
    expect(numberText('١٬٢٥٠٫٥')).toBe('1250.5')
    expect(numberText('850')).toBe('850')
  })
  it('knows when there is something to change', () => {
    expect(hasArabicDigits('٥')).toBe(true)
    expect(hasArabicDigits('5')).toBe(false)
  })
})

describe('late invoices (S2533)', () => {
  it('a part-paid late invoice is late too, and today is not late yet', () => {
    const w = overdueInvoiceWhere('2026-12-25')
    expect(w.status.in).toContain('PARTIALLY_PAID')
    expect(w.dueDate.lt.toISOString()).toBe('2026-12-25T00:00:00.000Z')
  })
})
