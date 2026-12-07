/** S493 (owner 8/12): the optional «why is this the answer» never travels with the question itself. */
import { describe, expect, it } from 'vitest'
import { quizQuestionSchema, stripQuestion } from '@/lib/quizzes/rules'
import { assignmentDataSchema, stripForStudent } from '@/lib/assignments/rules'

const q = quizQuestionSchema.parse({ id: 'q1', type: 'SINGLE', textAr: 'كام؟', options: [{ id: 'a', textAr: '1' }, { id: 'b', textAr: '2' }], correct: ['b'], explainAr: 'لأن 1+1 = 2' })

describe('S493 answer explanation', () => {
  it('is kept in the question data (bank / quiz block)', () => {
    expect(q.explainAr).toBe('لأن 1+1 = 2')
  })
  it('is never in the quiz question sent during a try', () => {
    expect(JSON.stringify(stripQuestion(q, 'seed', true))).not.toContain('1+1')
  })
  it('is never in a homework question sent to the student', () => {
    const a = assignmentDataSchema.parse({ questions: [{ id: 'h1', type: 'SINGLE', textAr: 'x', options: [{ id: 'a', textAr: '1' }], correct: ['a'], explainAr: 'سر الإجابة' }] })
    expect(JSON.stringify(stripForStudent(a))).not.toContain('سر الإجابة')
  })
  it('is optional (old questions still valid)', () => {
    expect(quizQuestionSchema.safeParse({ id: 'q2', type: 'TRUE_FALSE', correct: ['true'] }).success).toBe(true)
  })
})

// hunt 8/12: a birth date in the future / a typo year is refused
import { updateStudentSchema } from '@/lib/validation/student'
describe('student date of birth', () => {
  const dob = (d: string) => (updateStudentSchema as unknown as { shape: { dateOfBirth: { safeParse: (v: string) => { success: boolean } } } }).shape.dateOfBirth.safeParse(d).success
  it('a past date passes, a future date / typo year does not', () => {
    expect(dob('2015-03-04')).toBe(true)
    expect(dob('2999-01-01')).toBe(false)
    expect(dob('0201-05-03')).toBe(false)
  })
})
