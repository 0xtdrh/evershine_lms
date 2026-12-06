import { describe, expect, it } from 'vitest'
import { studentSees } from '@/lib/family/student-money'

describe('owner 7/12 — what money a student sees', () => {
  it("the parent's switch decides while a family account exists", () => {
    expect(studentSees(true, true)).toBe(true)
    expect(studentSees(false, true)).toBe(false)
  })
  it('no family account → always shown (nobody else could look after the child)', () => {
    expect(studentSees(false, false)).toBe(true)
    expect(studentSees(true, false)).toBe(true)
  })
})
