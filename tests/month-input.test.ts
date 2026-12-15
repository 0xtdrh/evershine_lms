import { describe, it, expect } from 'vitest'
import { monthOptions } from '@/components/ui/month-input'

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
