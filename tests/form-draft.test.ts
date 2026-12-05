import { describe, expect, it } from 'vitest'
import { draftUsable, draftValues, savedAgo, DRAFT_DAYS } from '@/lib/ui/form-draft'

describe('S360 form drafts', () => {
  it('keeps typed text, never passwords, pictures or big data', () => {
    expect(draftValues({ firstName: 'Mona', password: 'x1', profilePicture: 'data:image/jpeg;base64,aa', note: 'data:abc', age: 7, ok: true, empty: '', big: 'x'.repeat(3000), list: ['a'] }))
      .toEqual({ firstName: 'Mona', age: 7, ok: true, list: ['a'] })
  })
  it('offers a draft back only when recent and with something typed', () => {
    const now = Date.now()
    expect(draftUsable({ savedAt: now - 1000, values: { firstName: 'Mona' } }, now)).toBe(true)
    expect(draftUsable({ savedAt: now - 1000, values: { nationality: 'Egyptian' } }, now, { nationality: 'Egyptian' })).toBe(false)
    expect(draftUsable({ savedAt: now - (DRAFT_DAYS + 1) * 86_400_000, values: { firstName: 'Mona' } }, now)).toBe(false)
    expect(draftUsable(null, now)).toBe(false)
  })
  it('says how long ago', () => {
    expect(savedAgo(1000, 3000).ar).toBe('دلوقتي')
    expect(savedAgo(0, 20_000).ar).toBe('من 20 ثانية')
    expect(savedAgo(0, 180_000).ar).toBe('من 3 دقيقة')
  })
})
