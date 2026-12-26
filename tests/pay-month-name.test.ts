import { describe, expect, it } from 'vitest'
import { payMonthName } from '@/lib/i18n/labels'

describe('the month of a salary slip is in the language of the screen, whoever typed it', () => {
  it('both ways', () => {
    expect(payMonthName('December 2026', 'ar')).toBe('ديسمبر 2026')
    expect(payMonthName('ديسمبر 2026', 'ar')).toBe('ديسمبر 2026')
    expect(payMonthName('ديسمبر 2026', 'en')).toBe('December 2026')
    expect(payMonthName('may 2027', 'ar')).toBe('مايو 2027')
  })
  it('anything else stays as it is', () => {
    expect(payMonthName('2026-12', 'ar')).toBe('2026-12')
    expect(payMonthName(null, 'ar')).toBe('')
  })
})
