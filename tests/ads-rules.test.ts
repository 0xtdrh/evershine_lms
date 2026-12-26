import { describe, expect, it } from 'vitest'
import { adNumbers, adPath, adSchema, codeOfSource, isPerson, sourceOfAd, validCode, whatsappText } from '@/lib/ads/rules'

describe('S2775 ad links', () => {
  it('only opens our own pages', () => {
    expect(adPath('REGISTER', null)).toBe('/register')
    expect(adPath('COURSE', 'robotics-1')).toBe('/register?course=robotics-1')
    expect(adPath('FORM', '//evil.com')).toBe('/f/%2F%2Fevil.com')
    expect(adPath('GYM', null)).toBe('/gym')
    expect(adPath('SOMETHING', 'x')).toBe('/register')
    for (const targetRef of ['https://evil.com', '../x', 'a b', '']) expect(adSchema.safeParse({ name: 'Ad', target: 'FORM', targetRef }).success, targetRef).toBe(false)
    expect(adSchema.safeParse({ name: 'Ad', target: 'FORM', targetRef: 'camp-2027' }).success).toBe(true)
  })
  it('the code of an ad and the source of a customer', () => {
    expect(codeOfSource(sourceOfAd('abc234'))).toBe('abc234')
    expect(sourceOfAd('puzzle')).toBe('PUZZLE')
    expect(codeOfSource('REGISTER')).toBeNull(); expect(codeOfSource('AD:../x')).toBeNull(); expect(validCode("a' OR 1")).toBe(false)
    expect(whatsappText(null, 'كامب', 'abc234')).toContain('(إعلان: كامب · abc234)')
  })
  it('numbers: what one paying child cost; link previews are not people', () => {
    expect(adNumbers({ clicks: 40, customers: 10, joined: 5, paying: 4, cost: 1000 })).toMatchObject({ costPerPaying: 250, customerPct: 25 })
    expect(adNumbers({ clicks: 0, customers: 1, joined: 0, paying: 0, cost: 500 })).toMatchObject({ costPerPaying: null, customerPct: null })
    expect(isPerson('facebookexternalhit/1.1')).toBe(false); expect(isPerson(null)).toBe(false)
    expect(isPerson('Mozilla/5.0 (Linux; Android 14) [FBAN/FB4A]')).toBe(true)
  })
})
