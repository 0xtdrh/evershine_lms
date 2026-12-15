import { describe, expect, it } from 'vitest'
import { cleanNote, csvCell } from '@/lib/training/notes'

describe('S1012 training notes', () => {
  it('keeps the text, the page without its query, and a valid screen size', () => {
    expect(cleanNote({ text: '  الزرار مش واضح  ', page: '/dashboard/fees?token=abc#x', screen: '375x812' })).toEqual({ ok: true, text: 'الزرار مش واضح', page: '/dashboard/fees', screen: '375x812' })
    expect(cleanNote({ text: 'ok note', page: 'https://evil', screen: 'big' })).toEqual({ ok: true, text: 'ok note', page: '/', screen: '-' })
  })
  it('refuses an empty or a very long note', () => {
    expect(cleanNote({ text: ' ' }).ok).toBe(false)
    expect(cleanNote({ text: 'x'.repeat(2001) }).ok).toBe(false)
  })
  it('quotes CSV cells that need it', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('plain')).toBe('plain')
  })
})
