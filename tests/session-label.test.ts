import { describe, it, expect } from 'vitest'
import { sessionOfLabel, isExtraSession } from '@/lib/groups/session-label'

describe('S852 session label', () => {
  it('inside the month', () => { expect(sessionOfLabel(3, 4)).toMatch(/3/); expect(sessionOfLabel(3, 4)).not.toMatch(/extra|زيادة/) })
  it('past the month says extra, never «5 of 4»', () => {
    expect(isExtraSession(5, 4)).toBe(true)
    expect(sessionOfLabel(5, 4)).toMatch(/extra|زيادة/)
    expect(sessionOfLabel(5, 4)).not.toMatch(/5 of 4|5 من 4/)
  })
  it('no number = empty', () => { expect(sessionOfLabel(null, 4)).toBe('') })
})
