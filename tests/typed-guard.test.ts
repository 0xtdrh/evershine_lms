import { describe, expect, it } from 'vitest'
import { countsAsTyping } from '@/lib/ui/typed-guard'

describe('Q03 what counts as typing that must not be lost', () => {
  it('text boxes, text areas and editable boxes count', () => {
    expect(countsAsTyping({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(countsAsTyping({ tagName: 'input', type: 'tel' })).toBe(true)
    expect(countsAsTyping({ tagName: 'INPUT', type: 'number' })).toBe(true)
    expect(countsAsTyping({ tagName: 'TEXTAREA' })).toBe(true)
    expect(countsAsTyping({ tagName: 'DIV', isContentEditable: true })).toBe(true)
  })
  it('search boxes, passwords, ticks and files do not', () => {
    expect(countsAsTyping({ tagName: 'INPUT', type: 'search' })).toBe(false)
    expect(countsAsTyping({ tagName: 'INPUT', type: 'text', role: 'combobox' })).toBe(false)
    expect(countsAsTyping({ tagName: 'INPUT', type: 'password' })).toBe(false)
    expect(countsAsTyping({ tagName: 'INPUT', type: 'checkbox' })).toBe(false)
    expect(countsAsTyping({ tagName: 'INPUT', type: 'file' })).toBe(false)
    expect(countsAsTyping({ tagName: 'SELECT' })).toBe(false)
    expect(countsAsTyping(null)).toBe(false)
  })
})

import { changedSince, seenHeaders } from '@/lib/http/stale-edit'

describe('Q06 a save from an old tab is refused', () => {
  it('refuses only when the record changed after the form was opened', () => {
    expect(changedSince('2026-12-15T10:00:00.000Z', new Date('2026-12-15T10:05:00.000Z'))).toBe(true)
    expect(changedSince('2026-12-15T10:00:00.000Z', '2026-12-15T10:00:00.500Z')).toBe(false) // rounding grace
    expect(changedSince('2026-12-15T10:00:00.000Z', new Date('2026-12-15T09:00:00.000Z'))).toBe(false)
    expect(changedSince(null, new Date())).toBe(false) // old clients / one-field saves
    expect(changedSince('nonsense', new Date())).toBe(false)
  })
  it('builds the header from the time the form was opened', () => {
    expect(seenHeaders('2026-12-15T10:00:00.000Z')).toEqual({ 'x-tn-seen': '2026-12-15T10:00:00.000Z' })
    expect(seenHeaders(null)).toEqual({})
  })
})
