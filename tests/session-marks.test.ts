import { describe, expect, it } from 'vitest'
import { cleanMarks, cleanTicks, cleanFace, isSessionStar, starStreak, parentLine, facesShare, focusKeys, sadInARow, sessionDisliked, marksShare, readMarks } from '@/lib/session-marks/rules'

const S1 = [
  { key: 's01_square_by_square', ar: 'حرّك بيبو مربع مربع', en: 'Moved square by square' },
  { key: 's01_remembered_stop', ar: 'افتكر «قف» عند البيت', en: 'Remembered Stop' },
  { key: 's01_built_bibo', ar: 'ركّب بيبو صح', en: 'Built Bibo right' },
]

describe('session marks — editor input (S2478)', () => {
  it('takes up to 3 marks with a key and both languages; skill is optional', () => {
    const r = cleanMarks(S1)
    expect(r.problem).toBeNull()
    expect(r.marks.map((m) => m.key)).toEqual(S1.map((m) => m.key))
    expect(r.marks[0].skillId).toBeNull()
  })
  it('refuses 4 marks, a missing language, a bad or repeated key', () => {
    expect(cleanMarks([...S1, { key: 'x4', ar: 'a', en: 'b' }]).problem).toBeTruthy()
    expect(cleanMarks([{ key: 'k1', ar: 'عربي', en: '' }]).problem).toBeTruthy()
    expect(cleanMarks([{ key: 'K 1!', ar: 'a', en: 'b' }]).problem).toBeTruthy()
    expect(cleanMarks([{ key: 'k1', ar: 'a', en: 'b' }, { key: 'k1', ar: 'c', en: 'd' }]).problem).toBeTruthy()
  })
  it('no marks = fine (nothing to tick)', () => {
    expect(cleanMarks(null)).toEqual({ marks: [], problem: null })
    expect(readMarks('bad')).toEqual([])
  })
})

describe('ticks and the face (S2478 / S2479)', () => {
  it('only keys of this session, each once; faces are HAPPY / OK / SAD or nothing', () => {
    expect(cleanTicks(['s01_built_bibo', 's01_built_bibo', 'other'], S1)).toEqual(['s01_built_bibo'])
    expect(cleanFace('SAD')).toBe('SAD')
    expect(cleanFace('ANGRY')).toBeNull()
  })
  it('a star needs every mark; a session without marks never makes one; the streak counts from the newest', () => {
    expect(isSessionStar(S1.map((m) => m.key), S1)).toBe(true)
    expect(isSessionStar(['s01_built_bibo'], S1)).toBe(false)
    expect(isSessionStar([], [])).toBe(false)
    expect(starStreak([true, true, false, true])).toBe(2)
  })
})

describe('S2650: the share of the faces', () => {
  const r = (studentId: string, face: string | null) => ({ studentId, face })
  it('three answers of one child are never a percentage; three children are', () => {
    expect(facesShare([r('a', 'HAPPY'), r('a', 'HAPPY'), r('a', 'SAD')], 'HAPPY')).toBeNull()
    expect(facesShare([r('a', 'HAPPY'), r('b', 'HAPPY'), r('c', 'SAD'), r('d', null)], 'HAPPY')).toBe(67)
  })
})

describe('parent line, follow-up and numbers (S2482–S2487)', () => {
  it('the parent sees only what the child did, never the empty ones', () => {
    expect(parentLine(['s01_square_by_square', 's01_built_bibo'], S1, true)).toBe('النهارده: حرّك بيبو مربع مربع وركّب بيبو صح 👏')
    expect(parentLine(['s01_built_bibo'], S1, false)).toBe('Today: Built Bibo right 👏')
    expect(parentLine([], S1, true)).toBe('')
    // told on a later day: the day by name, never «today»
    expect(parentLine(['s01_built_bibo'], S1, true, 'الثلاثاء 22 ديسمبر')).toBe('الثلاثاء 22 ديسمبر: ركّب بيبو صح 👏')
  })
  it('a mark empty twice in a row → focus on it', () => {
    const last = [{ ticks: ['s01_built_bibo'], marks: S1 }, { ticks: ['s01_built_bibo', 's01_remembered_stop'], marks: S1 }]
    expect(focusKeys(last)).toEqual(['s01_square_by_square'])
    expect(focusKeys(last.slice(0, 1))).toEqual([])
  })
  it('SAD three times in a row; a session most children did not like', () => {
    expect(sadInARow(['SAD', 'SAD', 'SAD', 'HAPPY'])).toBe(true)
    expect(sadInARow(['SAD', null, 'SAD'])).toBe(false)
    expect(sessionDisliked(['SAD', 'SAD', 'HAPPY', null])).toBe(true)
    expect(sessionDisliked(['SAD', 'SAD'])).toBe(false)
    expect(sessionDisliked(['SAD', 'HAPPY', 'OK', 'SAD'])).toBe(false)
  })
  it('share of marks done alone is information (null when there are none)', () => {
    expect(marksShare([{ ticks: ['s01_built_bibo'], marks: S1 }, { ticks: [], marks: [] }])).toEqual({ done: 1, total: 3, pct: 33 })
    expect(marksShare([]).pct).toBeNull()
  })
})
