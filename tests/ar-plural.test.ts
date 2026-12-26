import { describe, expect, it } from 'vitest'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

describe('Arabic counts', () => {
  it('1 / 2 / 3-10 / 11+', () => {
    expect(arCount(1, AR_NOUN.student)).toBe('1 طالب')
    expect(arCount(2, AR_NOUN.student)).toBe('2 طالبين')
    expect(arCount(10, AR_NOUN.year)).toBe('10 سنين') // a child's age (owner 6/12: «10 سنة» was wrong)
    expect(arCount(14, AR_NOUN.year)).toBe('14 سنة')
    expect(arCount(6, AR_NOUN.student)).toBe('6 طلاب')
    expect(arCount(10, AR_NOUN.session)).toBe('10 حصص')
    expect(arCount(11, AR_NOUN.student)).toBe('11 طالب')
    expect(arCount(30, AR_NOUN.day)).toBe('30 يوم')
    expect(arCount(0, AR_NOUN.student)).toBe('0 طالب')
  })
  it('owner board: partners and event guests (23/12)', () => {
    expect(arCount(2, AR_NOUN.partner)).toBe('2 شريكين')
    expect(arCount(5, AR_NOUN.partner)).toBe('5 شركاء')
    expect(arCount(3, AR_NOUN.guest)).toBe('3 ضيوف')
  })
})
