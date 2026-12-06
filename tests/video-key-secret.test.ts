// Owner 6/12: protected videos have their own secret; keys sealed with the sign-in secret still open after it is set.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/cloudinary', () => ({ default: {}, generateRawPieceSignature: () => '', getBaseUploadFolder: () => 'x' }))
vi.mock('@/lib/settings/app-settings', () => ({ getSetting: async () => null, setSetting: async () => null }))
vi.mock('@/lib/notifications/events', () => ({ notifyUsers: async () => null }))
import { seal, unseal, unsealAny, videoKeyStatus } from '@/lib/videos/engine'

const env = { ...process.env }
describe('video key secret', () => {
  beforeEach(() => { process.env.NEXTAUTH_SECRET = 'sign-in-secret-1'; delete process.env.AUTH_SECRET; delete process.env.VIDEO_KEY_SECRET; delete process.env.VIDEO_KEY_SECRET_OLD })
  afterEach(() => { process.env = { ...env } })
  it('an old key (sealed with the sign-in secret) still opens once VIDEO_KEY_SECRET is set, and is marked old', () => {
    const key = Buffer.from('0123456789abcdef')
    const sealedOld = seal(key)
    expect(videoKeyStatus()).toBe('SHARED')
    process.env.VIDEO_KEY_SECRET = 'video-secret-A'
    expect(videoKeyStatus()).toBe('SEPARATE')
    const r = unsealAny(sealedOld)
    expect(r.key.equals(key)).toBe(true)
    expect(r.old).toBe(true)
    expect(unsealAny(seal(key)).old).toBe(false)
  })
  it('changing the sign-in secret no longer breaks a video sealed with VIDEO_KEY_SECRET', () => {
    process.env.VIDEO_KEY_SECRET = 'video-secret-A'
    const key = Buffer.from('fedcba9876543210')
    const sealed = seal(key)
    process.env.NEXTAUTH_SECRET = 'a-brand-new-sign-in-secret'
    expect(unseal(sealed).equals(key)).toBe(true)
  })
  it('an old VIDEO_KEY_SECRET listed in VIDEO_KEY_SECRET_OLD still opens; an unknown secret fails', () => {
    process.env.VIDEO_KEY_SECRET = 'video-secret-A'
    const key = Buffer.from('aaaaaaaaaaaaaaaa')
    const sealed = seal(key)
    process.env.VIDEO_KEY_SECRET = 'video-secret-B'
    expect(() => unseal(sealed)).toThrow()
    process.env.VIDEO_KEY_SECRET_OLD = 'video-secret-A'
    expect(unseal(sealed).equals(key)).toBe(true)
  })
})
