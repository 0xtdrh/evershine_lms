import { describe, expect, it } from 'vitest'
import { cleanEnglishName } from '@/lib/people/english-name'

describe('S1008 English names', () => {
  it('tidies spaces and capitals', () => {
    expect(cleanEnglishName('  youssef   ahmed SAYED ')).toEqual({ ok: true, value: 'Youssef Ahmed Sayed' })
    expect(cleanEnglishName("abd-el rahman o'neil")).toEqual({ ok: true, value: "Abd-El Rahman O'neil" })
  })
  it('refuses Arabic, digits, one word, empty and too long', () => {
    expect(cleanEnglishName('يوسف أحمد').ok).toBe(false)
    expect(cleanEnglishName('Youssef 2').ok).toBe(false)
    expect(cleanEnglishName('Youssef').ok).toBe(false)
    expect(cleanEnglishName('').ok).toBe(false)
    expect(cleanEnglishName(null).ok).toBe(false)
    expect(cleanEnglishName(`A ${'b'.repeat(130)}`).ok).toBe(false)
  })
})
