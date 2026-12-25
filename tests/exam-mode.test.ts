import { describe, expect, it } from 'vitest'
import { deadlineOf, examParts, examState, pctOf, readWork, workInteractive } from '@/lib/exam/rules'

const T = new Date('2026-12-26T10:00:00Z'), at = (s: number) => new Date(T.getTime() + s * 1000)
const exam = { kind: 'EXAM' as const, minutes: 30 }
describe('exam mode (S2771)', () => {
  it('nonsense is an explanation', () => { for (const v of [null, 'EXAM', { kind: 'x' }, { kind: 'EXAM', minutes: 1 }]) expect(readWork(v).kind).toBe('EXPLAIN') })
  it('the clock is the server’s, with a few seconds for the last answer', () => {
    const row = { deadlineAt: deadlineOf(T, 30), endedAt: null }
    expect(examState(exam, null, T)).toBe('NOT_STARTED')
    expect(examState(exam, row, at(1800))).toBe('RUNNING')
    expect(examState(exam, row, at(1804))).toBe('RUNNING')
    expect(examState(exam, row, at(1806))).toBe('OVER')
    expect(examState(exam, { ...row, endedAt: at(60) }, at(61))).toBe('OVER')
    expect(examState(exam, { ...row, endedAt: at(60), waiting: true }, at(90))).toBe('NOT_STARTED')
    expect(examState({ kind: 'HOMEWORK', minutes: 30 }, row, at(10))).toBe('NONE')
  })
  it('an exam says nothing: no hint, no verdict, no explanation; homework hides only the right answer', () => {
    const iv = { items: [{ id: 'a', explainAr: 'لأن', explainEn: 'because', onWrong: 'REWIND' }], hintsOn: true, showAnswer: true, showScore: true } as never
    const e = workInteractive(iv, 'EXAM')
    expect([e.hintsOn, e.showAnswer, e.showScore, e.items[0].explainAr, e.items[0].onWrong]).toEqual([false, false, false, '', 'CONTINUE'])
    const h = workInteractive(iv, 'HOMEWORK')
    expect([h.hintsOn, h.showAnswer, h.showScore]).toEqual([true, false, true])
    expect(workInteractive(iv, 'EXPLAIN')).toBe(iv)
  })
  it('tells the writer what cannot be counted', () => {
    const r = examParts([{ type: 'VIDEO', data: { interactive: { items: [{ qtype: 'MCQ' }, { qtype: 'SHORT' }, { kind: 'NOTE' }] } } }, { type: 'HTML', titleAr: 'لعبة', data: { fileId: 'f' } }, { type: 'H5P', data: {} }], () => 0)
    expect(r.questions).toBe(1)
    expect(r.warnings).toHaveLength(2)
    expect(examParts([], () => 0).warnings).toHaveLength(1)
  })
  it('percent', () => { expect(pctOf(2, 3)).toBe(66.7); expect(pctOf(0, 0)).toBeNull(); expect(pctOf(null, 5)).toBeNull() })
})
