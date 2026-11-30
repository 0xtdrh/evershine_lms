import { describe, expect, it } from 'vitest'
import { checkInteractive, evaluate, formulaAnswer, formulaValues, gradeItem, parseInteractive, readNumber, shuffled, stripInteractive, summarize } from '@/lib/videos/interactive'

const iv = parseInteractive({
  items: [
    { id: 'f', at: 10, qtype: 'FORMULA', textAr: 'بطارية {V} فولت ومقاومة {R} أوم. التيار كام مللي أمبير؟', formula: 'V / R * 1000', vars: [{ name: 'V', min: 3, max: 12, step: 1 }, { name: 'R', min: 100, max: 1000, step: 50 }], tolerancePct: 2, unit: 'mA', points: 2, hintAr: 'I = V ÷ R' },
    { id: 'o', at: 20, qtype: 'ORDER', textAr: 'رتّب', steps: [{ id: 's1', textAr: 'void setup()' }, { id: 's2', textAr: 'pinMode(13, OUTPUT)' }, { id: 's3', textAr: 'void loop()' }] },
    { id: 'm', at: 30, qtype: 'MATCH', textAr: 'وصّل', pairs: [{ id: 'a', rid: 'x9', leftAr: 'LED', rightAr: 'رجل 13' }, { id: 'b', rid: 'k2', leftAr: 'السالب', rightAr: 'GND' }] },
    { id: 'h', at: 40, qtype: 'HOTSPOT', textAr: 'دوس على رجل 13', image: 'https://example.org/uno.png', zones: [{ x: 70, y: 10, w: 10, h: 8 }] },
    { id: 'l', at: 50, qtype: 'LINE', textAr: 'أنهي سطر غلط؟', code: 'void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n}', codeLang: 'arduino', lines: [2] },
  ],
})!
const q = (id: string) => iv.items.find((i) => i.id === id)!

describe('S104 / S106 general question engines (video batch B1)', () => {
  it('the safe calculator: maths, functions, no code', () => {
    expect(evaluate('V / R * 1000', { V: 5, R: 250 })).toBe(20)
    expect(evaluate('2 ^ 3 ^ 2', {})).toBe(512)
    expect(evaluate('sqrt(16) + max(1, 7) - -2', {})).toBe(13)
    expect(() => evaluate('process.exit()', {})).toThrow()
    expect(() => evaluate('constructor', {})).toThrow()
    expect(() => evaluate('1 +', {})).toThrow()
  })
  it('each student gets his own numbers, the same on every visit; the formula is never sent', () => {
    const a = formulaValues(q('f'), 'student-A'), b = formulaValues(q('f'), 'student-B')
    expect(formulaValues(q('f'), 'student-A')).toEqual(a)
    expect(a.V).toBeGreaterThanOrEqual(3); expect(a.V).toBeLessThanOrEqual(12); expect(a.R % 50).toBe(0)
    expect(JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(formulaValues(q('f'), 'student-C')) === JSON.stringify(a)).toBe(false)
    const s = stripInteractive(iv, 'student-A').items.find((i) => i.id === 'f')!
    expect(s.textAr).toContain(`${a.V} فولت`)
    expect(JSON.stringify(stripInteractive(iv, 'student-A'))).not.toContain('V / R')
    const want = formulaAnswer(q('f'), 'student-A')!
    expect(gradeItem(q('f'), String(want), undefined, 'student-A').correct).toBe(true)
    expect(gradeItem(q('f'), String(want * 1.015), undefined, 'student-A').correct).toBe(true) // inside 2 %
    expect(gradeItem(q('f'), String(want * 1.1), undefined, 'student-A').correct).toBe(false)
    expect(readNumber('١٫٥ V')).toBe(1.5)
  })
  it('order: the student gets it mixed (never already right); graded by the exact order', () => {
    const s = stripInteractive(iv, 'st').items.find((i) => i.id === 'o')!
    expect(s.steps!.map((x) => x.id)).not.toEqual(['s1', 's2', 's3'])
    expect(gradeItem(q('o'), ['s1', 's2', 's3']).correct).toBe(true)
    expect(gradeItem(q('o'), ['s2', 's1', 's3']).correct).toBe(false)
    expect(shuffled([1, 2], 'any')).toEqual([2, 1])
  })
  it('match: the right side has its own ids (they do not tell the pairs)', () => {
    const s = stripInteractive(iv, 'st').items.find((i) => i.id === 'm')!
    expect(s.right!.map((x) => x.id).sort()).toEqual(['k2', 'x9'])
    expect(gradeItem(q('m'), ['a:x9', 'b:k2']).correct).toBe(true)
    expect(gradeItem(q('m'), ['a:k2', 'b:x9']).correct).toBe(false)
  })
  it('picture: inside the marked area is right; the areas are never sent', () => {
    expect(gradeItem(q('h'), '74.5,14').correct).toBe(true)
    expect(gradeItem(q('h'), '20,50').correct).toBe(false)
    expect(JSON.stringify(stripInteractive(iv).items.find((i) => i.id === 'h'))).not.toContain('zones')
  })
  it('wrong line: tap the line; the right line numbers are never sent', () => {
    expect(gradeItem(q('l'), '2').correct).toBe(true)
    expect(gradeItem(q('l'), '5').correct).toBe(false)
    expect(JSON.stringify(stripInteractive(iv).items.find((i) => i.id === 'l'))).not.toContain('"lines"')
  })
  it('the hint halves the points; a hint without an answer is not «answered»', () => {
    const base = { correct: true, firstCorrect: true, points: 0, maxPoints: 0, tries: 1 }
    expect(summarize(iv, [{ itemId: 'f', ...base, hintUsed: true }]).score).toBe(1)
    expect(summarize(iv, [{ itemId: 'f', ...base }]).score).toBe(2)
    expect(summarize(iv, [{ itemId: 'f', ...base, tries: 0, hintUsed: true }]).answered).toBe(0)
    // owner 30/11: the video's % and one question's own %
    expect(summarize({ ...iv, hintKeepPct: 25 }, [{ itemId: 'f', ...base, hintUsed: true }]).score).toBe(0.5)
    expect(summarize({ ...iv, items: iv.items.map((i) => (i.id === 'f' ? { ...i, hintKeepPct: 100 } : i)) }, [{ itemId: 'f', ...base, hintUsed: true }]).score).toBe(2)
    expect(stripInteractive({ ...iv, hintsOn: false }).items.find((i) => i.id === 'f')!.hasHint).toBe(false)
  })
  it('editor checks for the new types', () => {
    expect(checkInteractive(iv)).toEqual([])
    const bad = parseInteractive({ items: [
      { id: 'a', at: 1, qtype: 'FORMULA', textAr: '{X} + {Y}', formula: 'X + ', vars: [{ name: 'X', min: 1, max: 2 }] },
      { id: 'b', at: 2, qtype: 'HOTSPOT', textAr: 'x' },
      { id: 'c', at: 3, qtype: 'LINE', textAr: 'x', code: 'a\nb', lines: [5] },
    ] })!
    const p = checkInteractive(bad).join(' | ')
    expect(p).toContain('formula does not work'); expect(p).toContain('{name}'); expect(p).toContain('add the picture'); expect(p).toContain('not in the code')
  })
})
