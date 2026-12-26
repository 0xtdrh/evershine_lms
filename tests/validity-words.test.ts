import { describe, expect, it } from 'vitest'
import { validityWords } from '@/lib/ui/validity-words'

const ok = { valueMissing: false, rangeOverflow: false, rangeUnderflow: false, typeMismatch: false, tooShort: false, stepMismatch: false, badInput: false }
describe('S2553: a wrong box speaks the system language', () => {
  it('more than what is left names the limit', () => expect(validityWords({ ...ok, rangeOverflow: true }, { max: '450' })?.ar).toBe('أقصى حاجة 450'))
  it('empty and unticked are different words', () => {
    expect(validityWords({ ...ok, valueMissing: true }, { type: 'text' })?.ar).toBe('املا الخانة دي')
    expect(validityWords({ ...ok, valueMissing: true }, { type: 'checkbox' })?.ar).toContain('علّم')
  })
  it('unknown problem → the browser says it', () => expect(validityWords(ok, {})).toBeNull())
})
