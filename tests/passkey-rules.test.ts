import { describe, expect, it } from 'vitest'
import { canUsePasskey, cleanDeviceName, deviceLabel, rpFrom } from '@/lib/security/passkey-rules'

describe('passkey rules (schools part ب piece 3)', () => {
  it('families only — staff keep password + app code', () => {
    for (const r of ['PARENT', 'GUARDIAN', 'STUDENT']) expect(canUsePasskey(r)).toBe(true)
    for (const r of ['SUPER_ADMIN', 'ADMIN', 'SECRETARY', 'TEACHER', 'PARTNER', '', null]) expect(canUsePasskey(r)).toBe(false)
  })

  it('the site: host name without the port + exact origin; plain http only on this computer', () => {
    expect(rpFrom('https://evershine-lms-technova.vercel.app/x')).toEqual({ rpID: 'evershine-lms-technova.vercel.app', origin: 'https://evershine-lms-technova.vercel.app' })
    expect(rpFrom('http://localhost:3100')).toEqual({ rpID: 'localhost', origin: 'http://localhost:3100' })
    expect(rpFrom('http://example.com')).toBeNull()
    expect(rpFrom('not a url')).toBeNull()
  })

  it('a readable device name from the browser', () => {
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14; SM-A546E) Chrome/120', '2026-12-16').ar).toBe('موبايل سامسونج — 16/12')
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', '2026-12-16').en).toBe('iPhone — 16/12')
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 13; RMX3511)', '2026-01-05').ar).toBe('موبايل ريلمي — 05/01')
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', '2026-12-16').ar).toBe('كمبيوتر ويندوز — 16/12')
    expect(deviceLabel(null, '2026-12-16').ar).toBe('جهاز — 16/12')
  })

  it('a typed device name: 2–60 letters', () => {
    expect(cleanDeviceName('  موبايل   ماما ')).toBe('موبايل ماما')
    expect(cleanDeviceName('x')).toBeNull()
    expect(cleanDeviceName('a'.repeat(61))).toBeNull()
    expect(cleanDeviceName(5)).toBeNull()
  })
})
