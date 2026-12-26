import { describe, expect, it } from 'vitest'
import { allowedIn, DEFAULT_MAKEUP, makeupSettingsSchema, whyNot } from '@/lib/makeup/rules'

describe('S2800: makeup sessions switched off in some places', () => {
  it('off everywhere, off in one place, on in the others', () => {
    const s = { ...DEFAULT_MAKEUP, offPlaces: ['partner-1'] }
    expect([allowedIn(s, 'partner-1'), allowedIn(s, 'branch-1'), allowedIn({ ...s, on: false }, 'branch-1')]).toEqual([false, true, false])
    expect(whyNot({ settings: { ...s, on: allowedIn(s, 'partner-1') }, status: 'ABSENT', daysAgo: 1, booked: null, left: 1 })).toBe('OFF')
  })
  it('settings saved before this keep working, and only real lists are taken', () => {
    expect({ ...DEFAULT_MAKEUP, ...{ on: true, count: 2 } }.offPlaces).toEqual([])
    expect(makeupSettingsSchema.safeParse({ offPlaces: ['a'] }).success).toBe(true)
    expect(makeupSettingsSchema.safeParse({ offPlaces: 'a' }).success).toBe(false)
  })
})
