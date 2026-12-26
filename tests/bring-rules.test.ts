import { describe, expect, it } from 'vitest'
import { bringSaveSchema, levelSessionNo, pickBring, type BringNoteRow } from '@/lib/bring/rules'

const n = (scope: string, refId: string, textAr: string, sessionNo = 0, textEn = ''): BringNoteRow => ({ scope, refId, sessionNo, textAr, textEn })
const at = { trackId: 'T', courseId: 'C', levelId: 'L', sessionNo: 3 }

describe('S2403 what to bring', () => {
  it('the most exact note wins: session > level > course > track', () => {
    const all = [n('TRACK', 'T', 'مسار'), n('COURSE', 'C', 'كورس'), n('LEVEL', 'L', 'مستوى'), n('SESSION', 'L', 'حصة 3', 3)]
    expect(pickBring(all, at)?.ar).toBe('حصة 3')
    expect(pickBring(all, { ...at, sessionNo: 4 })?.ar).toBe('مستوى')
    expect(pickBring(all.slice(0, 2), at)?.ar).toBe('كورس')
    expect(pickBring(all.slice(0, 1), at)?.ar).toBe('مسار')
  })
  it('nothing written = null (the caller shows the general sentence)', () => {
    expect(pickBring([], at)).toBeNull()
    expect(pickBring([n('LEVEL', 'OTHER', 'x')], at)).toBeNull()
  })
  it('a session note of another level never leaks', () => {
    expect(pickBring([n('SESSION', 'L2', 'غلط', 3)], at)).toBeNull()
  })
  it('a missing language falls back to the other one', () => {
    expect(pickBring([n('LEVEL', 'L', 'مياه')], at)).toEqual({ ar: 'مياه', en: 'مياه' })
    expect(pickBring([n('LEVEL', 'L', 'مياه', 0, 'Water')], at)).toEqual({ ar: 'مياه', en: 'Water' })
  })
  it('session number inside the level from the cycle', () => {
    expect(levelSessionNo(1, 4, 3)).toBe(3)
    expect(levelSessionNo(2, 4, 1)).toBe(5)
    expect(levelSessionNo(0, 0, 0)).toBe(1)
  })
  it('a session note needs its number; others have none', () => {
    expect(bringSaveSchema.safeParse({ scope: 'SESSION', refId: 'L', sessionNo: 0, textAr: 'x' }).success).toBe(false)
    expect(bringSaveSchema.safeParse({ scope: 'LEVEL', refId: 'L', sessionNo: 2, textAr: 'x' }).success).toBe(false)
    expect(bringSaveSchema.safeParse({ scope: 'SESSION', refId: 'L', sessionNo: 2, textAr: 'x' }).success).toBe(true)
  })
})
