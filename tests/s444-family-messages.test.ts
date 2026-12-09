import { describe, expect, it } from 'vitest'
import { arDay } from '@/lib/dates/cairo'
import { birthdayTextAr } from '@/lib/birthdays/birthdays'

describe('S444 family messages', () => {
  it('a day reads «الأربعاء 9 ديسمبر» with Latin digits, never 2026-12-09', () => {
    expect(arDay('2026-12-09')).toBe('الأربعاء، 9 ديسمبر')
    expect(arDay('2026-12-09')).not.toMatch(/2026-12/)
  })
  it('a Date is read in Cairo time (23:30 Cairo on the 9th is still the 9th)', () => {
    expect(arDay(new Date('2026-12-09T21:30:00Z'))).toBe('الأربعاء، 9 ديسمبر')
  })
  it('empty or odd values do not break a message', () => {
    expect(arDay(null)).toBe('')
    expect(arDay('soon')).toBe('soon')
  })
  it('a girl gets «وانتي طيبة» on her birthday', () => {
    expect(birthdayTextAr('Mona', true)).toContain('وانتي طيبة')
    expect(birthdayTextAr('Omar')).toContain('وانت طيب')
  })
})
