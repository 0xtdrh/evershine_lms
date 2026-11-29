import { describe, expect, it } from 'vitest'
import { gradeCodeOutputs, stripForStudent, normalizeOutput, type AssignmentData } from '@/lib/assignments/rules'

describe('S100 code homework: the server decides, hidden tests stay hidden', () => {
  const tests = [{ id: 't1', expected: 'Hello\n' }, { id: 't2', expected: '42' }]

  it('ignores the «passed» the browser sends: only the real output counts', () => {
    const r = gradeCodeOutputs(tests, [{ id: 't1', output: 'Hello  ' }, { id: 't2', output: 'oops', passed: true } as never, { id: 'tX', output: 'x' }])
    expect(r).toEqual([{ id: 't1', passed: true, output: 'Hello  ' }, { id: 't2', passed: false, output: 'oops' }])
  })

  it('compares like the browser does (trailing spaces / line ends)', () => {
    expect(normalizeOutput('a  \r\nb\n\n')).toBe('a\nb')
  })

  it('a hidden test never sends its expected output to the student; a normal one does', () => {
    const data = { questions: [], code: { language: 'python', starter: '', tests: [{ id: 'a', input: '1', expected: 'secret', points: 1, hidden: true }, { id: 'b', input: '2', expected: 'shown', points: 1, hidden: false }] } } as unknown as AssignmentData
    const out = stripForStudent(data) as unknown as { code: { tests: { id: string; expected: string; input: string }[] } }
    expect(out.code.tests.find((t) => t.id === 'a')!.expected).toBe('')
    expect(out.code.tests.find((t) => t.id === 'a')!.input).toBe('1')
    expect(out.code.tests.find((t) => t.id === 'b')!.expected).toBe('shown')
  })
})
