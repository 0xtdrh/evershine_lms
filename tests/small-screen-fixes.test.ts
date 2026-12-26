import { describe, expect, it } from 'vitest'
import { arDay } from '@/lib/dates/cairo'
import { detailAr } from '@/lib/sensitive/detail-words'

describe('arDay', () => {
  it('a day, and a full moment (its Cairo day) — never the raw text', () => {
    expect(arDay('2026-12-26')).toContain('26')
    expect(arDay('2026-12-26T03:59:56.702Z')).toBe(arDay('2026-12-26'))
    expect(arDay('2026-12-26T23:30:00.000Z')).toBe(arDay('2026-12-27')) // after midnight in Cairo
    expect(arDay('soon')).toBe('soon')
  })
})

describe('«who saw what» in Arabic', () => {
  it('known words are translated, names and numbers stay', () => {
    expect(detailAr('students list · 12 rows')).toBe('قايمة الطلاب · 12 صف')
    expect(detailAr('pay statement · كريم · 2026-11')).toBe('كشف أجر · كريم · 2026-11')
    expect(detailAr('something new')).toBe('something new')
  })
})
