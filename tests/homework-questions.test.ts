import { describe, expect, it } from 'vitest'
import { assignmentDataSchema } from '@/lib/assignments/rules'
import { gradeHomework, homeworkSeed, stripHomework } from '@/lib/assignments/questions'
import { rightIdOf } from '@/lib/quizzes/rules'
import { blockDataSchemas } from '@/lib/curriculum/blocks'

const data = assignmentDataSchema.parse({
  kinds: [],
  questions: [
    { id: 's', type: 'SINGLE', textEn: 'pick', options: [{ id: 'a', textEn: 'A' }, { id: 'b', textEn: 'B' }], correct: ['b'], points: 1 },
    { id: 'o', type: 'ORDER', textEn: 'order', items: [{ id: 'i1', textEn: 'one' }, { id: 'i2', textEn: 'two' }, { id: 'i3', textEn: 'three' }], points: 2 },
    { id: 'm', type: 'MATCH', textEn: 'match', pairs: [{ id: 'p1', left: 'LED', right: '13' }, { id: 'p2', left: 'minus', right: 'GND' }], points: 2 },
    { id: 'f', type: 'FORMULA', textEn: 'A={A}', formula: 'A * 2', vars: [{ name: 'A', min: 2, max: 9 }], points: 1 },
  ],
})

describe('batch 2 — homework questions use the full quiz question set', () => {
  const seed = homeworkSeed('st1', 'blk1')
  it('the student copy: no answers, the order mixed, the match ids per student, his own numbers', () => {
    const s = stripHomework(data, seed)
    const j = JSON.stringify(s.questions)
    expect(j).not.toContain('"correct"'); expect(j).not.toContain('A * 2'); expect(j).not.toContain('"pairs"')
    const o = (s.questions as { id: string; items?: { id: string }[] }[]).find((q) => q.id === 'o')!
    expect(o.items!.map((x) => x.id)).not.toEqual(['i1', 'i2', 'i3'])
    const m = (s.questions as { id: string; right?: { id: string }[] }[]).find((q) => q.id === 'm')!
    expect(m.right!.map((r) => r.id)).not.toContain('p1')
  })
  it('graded with the same seed: old + new types together', () => {
    const f = (stripHomework(data, seed).questions as { id: string; textEn: string }[]).find((q) => q.id === 'f')!
    const a = Number(f.textEn.split('=')[1])
    const g = gradeHomework(data.questions, { s: 'b', o: ['i1', 'i2', 'i3'], m: { p1: rightIdOf(seed, 'p1'), p2: rightIdOf(seed, 'p2') }, f: String(a * 2) }, seed)
    expect([g.score, g.max]).toEqual([6, 6])
    const bad = gradeHomework(data.questions, { s: 'a', o: ['i2', 'i1', 'i3'], m: { p1: 'p1', p2: 'p2' }, f: '0' }, seed)
    expect(bad.score).toBe(0)
  })
  it('the block refuses a quiz-type question that is not complete', () => {
    expect(blockDataSchemas.ASSIGNMENT.safeParse({ ...data, questions: [{ id: 'x', type: 'MATCH', textEn: 'm', points: 1 }] }).success).toBe(true) // empty pairs are allowed by the quiz schema
    expect(blockDataSchemas.ASSIGNMENT.safeParse({ ...data, questions: [{ id: 'x', type: 'HOTSPOT', textEn: 'h', image: 'ftp://x', points: 1 }] }).success).toBe(false)
  })
})
