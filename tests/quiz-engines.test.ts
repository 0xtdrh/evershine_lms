import { describe, expect, it } from 'vitest'
import { asEngineItem, gradeQuiz, gradeQuizQuestion, quizQuestionSchema, rightIdOf, stripQuestion } from '@/lib/quizzes/rules'
import { formulaAnswer } from '@/lib/videos/interactive'

const Q = (o: Record<string, unknown>) => quizQuestionSchema.parse({ id: 'q', textEn: 'x', points: 2, ...o })

describe('S104 / S106 / S107 — the general engines in the quiz', () => {
  const f = Q({ type: 'FORMULA', textAr: 'بطارية {V} فولت ومقاومة {R}', formula: 'V / R * 1000', vars: [{ name: 'V', min: 3, max: 12 }, { name: 'R', min: 100, max: 900, step: 50 }], tolerancePct: 1, unit: 'mA', hintAr: 'قانون أوم' })
  it('formula: each try gets its own numbers; the formula never reaches the student; graded with the try\'s numbers', () => {
    const s = stripQuestion(f, 'try-1', false)
    expect(s.textAr).not.toContain('{V}')
    expect(JSON.stringify(s)).not.toContain('V / R')
    expect(s).toMatchObject({ hasHint: true, unit: 'mA' })
    const want = formulaAnswer(asEngineItem(f), 'try-1')!
    expect(gradeQuizQuestion(f, String(want), 'try-1').correct).toBe(true)
    expect(gradeQuizQuestion(f, String(want * 1.2), 'try-1').correct).toBe(false)
  })
  it('a hint asked during the try halves that question', () => {
    const want = formulaAnswer(asEngineItem(f), 't')!
    expect(gradeQuiz([f], { q: String(want) }, { seed: 't' }).score).toBe(2)
    expect(gradeQuiz([f], { q: String(want) }, { seed: 't', hints: ['q'] }).score).toBe(1)
  })
  it('owner 30/11: the % kept after a hint is a setting; a hint can be switched off for one question', () => {
    const want = formulaAnswer(asEngineItem(f), 't')!
    expect(gradeQuiz([{ ...f, hintKeepPct: 75 }], { q: String(want) }, { seed: 't', hints: ['q'] }).score).toBe(1.5)
    expect(gradeQuiz([{ ...f, hintKeepPct: 0 }], { q: String(want) }, { seed: 't', hints: ['q'] }).score).toBe(0)
    expect(stripQuestion({ ...f, hintOff: true }, 't', false).hasHint).toBe(false)
    expect(stripQuestion({ ...f, hintKeepPct: 80 }, 't', false)).toMatchObject({ hasHint: true, hintKeepPct: 80 })
  })
  it('match: the right side has an id per try, so the ids do not give the pairs away', () => {
    const m = Q({ type: 'MATCH', pairs: [{ id: 'a', left: 'LED', right: '13' }, { id: 'b', left: 'minus', right: 'GND' }] })
    const s = stripQuestion(m, 'try-9', false)
    expect(s.right.map((r) => r.id)).not.toContain('a')
    expect(gradeQuizQuestion(m, { a: 'a', b: 'b' }, 'try-9').points).toBe(0) // the old trick does not work
    expect(gradeQuizQuestion(m, { a: rightIdOf('try-9', 'a'), b: rightIdOf('try-9', 'b') }, 'try-9').correct).toBe(true)
  })
  it('picture, robot and HTML questions are graded by the shared engines', () => {
    const h = Q({ type: 'HOTSPOT', image: '/x.png', zones: [{ x: 10, y: 10, w: 20, h: 20 }] })
    expect(gradeQuizQuestion(h, '15,15').correct).toBe(true)
    expect(JSON.stringify(stripQuestion(h, 's', false))).not.toContain('zones')
    const r = Q({ type: 'ROBOT', robot: { cols: 3, rows: 3, cells: { '2,0': 'GOAL' }, start: { x: 0, y: 0, dir: 'E' }, moves: ['F'] } })
    expect(gradeQuizQuestion(r, JSON.stringify([{ op: 'F' }, { op: 'F' }])).correct).toBe(true)
    expect(gradeQuizQuestion(r, JSON.stringify([{ op: 'F' }])).correct).toBe(false)
    const t = Q({ type: 'HTML', htmlFile: { fileId: 'f' }, htmlRule: 'NUMBER', htmlNumber: 50, tolerancePct: 10 })
    expect(gradeQuizQuestion(t, '54').correct).toBe(true)
    expect(stripQuestion(t, 's', false)).toMatchObject({ html: true })
    expect(JSON.stringify(stripQuestion(t, 's', false))).not.toContain('"50')
  })
})
