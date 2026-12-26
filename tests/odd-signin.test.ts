import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/settings/app-settings', () => ({ getSetting: vi.fn(), setSetting: vi.fn() }))
vi.mock('@/lib/security/alerts', () => ({ securityAlert: vi.fn() }))
import { deviceOf, oddSignIn } from '@/lib/security/odd-signin'

describe('S312 unusual staff sign-in', () => {
  it('a browser update is the same device', () => {
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile')).toBe(deviceOf('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile'))
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1')).toBe('ios/safari')
  })
  it('night and new device for staff', () => {
    expect(oddSignIn({ role: 'ACCOUNTANT', cairoHour: 2, device: 'a', known: ['a'] })).toEqual({ night: true, newDevice: false })
    expect(oddSignIn({ role: 'ADMIN', cairoHour: 14, device: 'b', known: ['a'] })).toEqual({ night: false, newDevice: true })
  })
  it('the very first sign-in is not «new»; families are never checked', () => {
    expect(oddSignIn({ role: 'SECRETARY', cairoHour: 10, device: 'a', known: [] }).newDevice).toBe(false)
    expect(oddSignIn({ role: 'PARENT', cairoHour: 2, device: 'b', known: ['a'] })).toEqual({ night: false, newDevice: false })
  })
})
