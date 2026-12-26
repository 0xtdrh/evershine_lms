import { describe, expect, it } from 'vitest'
import { arDay } from '@/lib/dates/cairo'

describe('arDay', () => {
  it('a day, and a full moment (its Cairo day) — never the raw text', () => {
    expect(arDay('2026-12-26')).toContain('26')
    expect(arDay('2026-12-26T03:59:56.702Z')).toBe(arDay('2026-12-26'))
    expect(arDay('2026-12-26T23:30:00.000Z')).toBe(arDay('2026-12-27')) // after midnight in Cairo
    expect(arDay('soon')).toBe('soon')
  })
})
