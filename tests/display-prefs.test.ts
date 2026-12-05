import { describe, expect, it } from 'vitest'
import { DISPLAY_PREFS_SCRIPT, cleanPrefs, prefAttributes } from '@/lib/ui/display-prefs'
import { changeTone } from '@/lib/screens/numbers'

describe('S356 / S359 display choices', () => {
  it('cleans unknown values back to normal', () => {
    expect(cleanPrefs({ density: 'huge', text: 'tiny', contrast: 'yes' })).toEqual({ density: 'normal', text: 'normal', contrast: false })
    expect(cleanPrefs({ density: 'compact', text: 'larger', contrast: '1' })).toEqual({ density: 'compact', text: 'larger', contrast: true })
  })
  it('puts nothing on the page for the defaults', () => {
    expect(prefAttributes({ density: 'normal', text: 'normal', contrast: false })).toEqual({ 'data-density': null, 'data-text': null, 'data-contrast': null })
    expect(prefAttributes({ density: 'comfortable', text: 'large', contrast: true })).toEqual({ 'data-density': 'comfortable', 'data-text': 'large', 'data-contrast': 'more' })
  })
  it('the head script applies the same rules', () => {
    const attrs: Record<string, string> = {}
    const store: Record<string, string> = { tn_density: 'compact', tn_text: 'huge', tn_contrast: '1' }
    const document = { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v } } }
    const localStorage = { getItem: (k: string) => store[k] ?? null }
    new Function('document', 'localStorage', DISPLAY_PREFS_SCRIPT)(document, localStorage)
    expect(attrs).toEqual({ 'data-density': 'compact', 'data-contrast': 'more' })
  })
})

describe('S363 arrows mean good or bad', () => {
  it('up is good unless the number is a cost', () => {
    expect(changeTone(12)).toBe('good')
    expect(changeTone(-5)).toBe('bad')
    expect(changeTone(12, true)).toBe('bad')
    expect(changeTone(-5, true)).toBe('good')
    expect(changeTone(0)).toBeNull()
    expect(changeTone(null)).toBeNull()
  })
})
