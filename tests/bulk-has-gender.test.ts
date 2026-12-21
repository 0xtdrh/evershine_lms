import { describe, it, expect } from 'vitest'
import { fillText, textProblems } from '@/lib/bulk-messages/rules'

describe('S946 {عنده} follows the child', () => {
  it('boy / girl / two children', () => {
    expect(fillText('{child} {عنده} حصة بكرة', { child: 'كريم' })).toBe('كريم عنده حصة بكرة')
    expect(fillText('{child} {عنده} حصة بكرة', { child: 'مريم', girl: true })).toBe('مريم عندها حصة بكرة')
    expect(fillText('{child} {has} حصة بكرة', { child: 'كريم و مريم', several: true })).toBe('كريم و مريم عندهم حصة بكرة')
  })
  it('is a known placeholder', () => { expect(textProblems('{child} {عنده} حصة بكرة')).toEqual([]) })
  it('an unknown Arabic placeholder is still caught', () => { expect(textProblems('{عندي} حصة')).toContain('UNKNOWN_PLACEHOLDER') })
})
