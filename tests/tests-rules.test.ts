import { describe, expect, it } from 'vitest'
import { checkTest, levelOutcome, levelState, nextLevelQuestion, scoreTrack, settingsSchema, stripQuestion, whoAnswers, type TestOutcome, type TestQuestion } from '@/lib/tests/rules'

const opt = (id: string, extra: Partial<TestQuestion['options'][number]> = {}) => ({ id, textEn: id, textAr: id, imageUrl: null, points: {}, correct: false, ...extra })
const out = (key: string): TestOutcome => ({ key, titleEn: key, titleAr: key, textEn: '', textAr: '', imageUrl: null, emoji: null, courseSlug: null, levelId: null })

describe('6-6 tests engine', () => {
  it('TRACK: the outcome with the most points wins; ties go to the first', () => {
    const qs: TestQuestion[] = [
      { id: 'q1', textEn: 'a', textAr: 'a', imageUrl: null, level: 0, options: [opt('a', { points: { robots: 2 } }), opt('b', { points: { code: 2 } })] },
      { id: 'q2', textEn: 'b', textAr: 'b', imageUrl: null, level: 0, options: [opt('a', { points: { robots: 1, code: 1 } }), opt('b', { points: { code: 3 } })] },
    ]
    expect(scoreTrack(qs, [out('robots'), out('code')], { q1: 'a', q2: 'b' }).outcome?.key).toBe('code')
    expect(scoreTrack(qs, [out('robots'), out('code')], { q1: 'a', q2: 'a' }).scores).toEqual({ robots: 3, code: 1 })
    expect(scoreTrack(qs, [out('robots'), out('code')], {}).outcome?.key).toBe('robots')
  })

  const lq = (id: string, level: number): TestQuestion => ({ id, textEn: id, textAr: id, imageUrl: null, level, options: [opt('r', { correct: true }), opt('w')] })
  const QS = [lq('e1', 0), lq('e2', 0), lq('e3', 0), lq('m1', 1), lq('m2', 1), lq('h1', 2), lq('h2', 2)]
  const S = settingsSchema.parse({ perLevel: 2, passRight: 2, stopAfterWrong: 2, maxQuestions: 12 })
  const order = QS.map((q) => q.id)

  it('LEVEL: climbs while right, stops early after 2 wrong in a level', () => {
    expect(nextLevelQuestion(QS, S, {}, order)?.id).toBe('e1')
    expect(nextLevelQuestion(QS, S, { e1: 'r', e2: 'r' }, order)?.id).toBe('m1')
    const st = levelState(QS, S, { e1: 'r', e2: 'r', m1: 'w', m2: 'w' }, order)
    expect(st).toMatchObject({ done: true, passedLevel: 0, reason: 'WRONG' })
    expect(nextLevelQuestion(QS, S, { e1: 'r', e2: 'r', m1: 'w', m2: 'w' }, order)).toBeNull()
  })

  it('LEVEL: a level with 1 right + 1 wrong (pass needs 2) ends the test at the level before', () => {
    expect(levelState(QS, S, { e1: 'r', e2: 'w' }, order)).toMatchObject({ done: true, passedLevel: null })
  })

  it('LEVEL: all right → the top; the outcome follows the passed level', () => {
    const all = { e1: 'r', e2: 'r', m1: 'r', m2: 'r', h1: 'r', h2: 'r' }
    expect(levelState(QS, S, all, order)).toMatchObject({ done: true, passedLevel: 2, reason: 'TOP' })
    const outs = [out('none'), out('easy'), out('mid'), out('hard')]
    expect(levelOutcome(outs, QS, null)?.key).toBe('none')
    expect(levelOutcome(outs, QS, 0)?.key).toBe('easy')
    expect(levelOutcome(outs, QS, 2)?.key).toBe('hard')
  })

  it('LEVEL: never more than maxQuestions', () => {
    const s = settingsSchema.parse({ perLevel: 3, passRight: 3, stopAfterWrong: 3, maxQuestions: 2 })
    expect(levelState(QS, s, { e1: 'r', e2: 'r' }, order)).toMatchObject({ done: true, reason: 'MAX' })
  })

  it('the player never gets the points or the right answer', () => {
    const q = stripQuestion(lq('x', 0))
    expect(JSON.stringify(q)).not.toContain('correct')
    expect(JSON.stringify(stripQuestion({ ...lq('x', 0), options: [opt('a', { points: { robots: 3 } }), opt('b')] }))).not.toContain('points')
  })

  it('who answers: by age the child from 9; publish checks', () => {
    const s = settingsSchema.parse({})
    expect([whoAnswers(s, 6), whoAnswers(s, 10), whoAnswers(s, null)]).toEqual(['PARENT', 'CHILD', 'PARENT'])
    expect(checkTest('LEVEL', [{ ...lq('x', 0), options: [opt('a'), opt('b')] }], [out('a')]).map((x) => x.en)[0]).toContain('no right answer')
    expect(checkTest('TRACK', [], [out('a')]).length).toBe(2)
  })
})
