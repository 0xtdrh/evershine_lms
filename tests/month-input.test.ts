import { describe, it, expect } from 'vitest'
import { monthOptions, monthName, slipMonthText, ymOfMonthText } from '@/components/ui/month-input'

describe('S1032 month picker', () => {
  it('lists newest first up to max, and always keeps the chosen month', () => {
    const o = monthOptions('2026-12', '2026-12', undefined, '2026-12')
    expect(o[0]).toBe('2026-12')
    expect(o[1]).toBe('2026-11')
    expect(o).toContain('2024-01')
    expect(monthOptions('2020-05', '2026-12', undefined, '2026-12')).toContain('2020-05')
  })
  it('without max offers 12 months ahead (budgets)', () => {
    expect(monthOptions('2026-12', '2026-12')[0]).toBe('2027-12')
  })
})

describe('monthName (profitability cards, test 16/12)', () => {
  it('writes the month in words with Latin digits', () => {
    expect(monthName('2026-09', true)).toBe('سبتمبر 2026')
    expect(monthName('2026-09', false)).toBe('September 2026')
    expect(monthName('2026-09', true, true)).toBe('سبتمبر')
    expect(monthName('bad', true)).toBe('bad')
  })
})

describe('salary slip month text (test 16/12)', () => {
  it('goes both ways with the English text the server reads', () => {
    expect(slipMonthText('2026-11')).toBe('November 2026')
    expect(ymOfMonthText('November 2026')).toBe('2026-11')
    expect(ymOfMonthText('june 2026')).toBe('2026-06')
    expect(ymOfMonthText('نوفمبر 2026')).toBeNull()
    expect(new Date(`${slipMonthText('2026-02')} 1`).getMonth()).toBe(1)
  })
})
