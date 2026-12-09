/** 9/12 the phone ID card: a family photo is judged by its first bytes, never by the name / type the browser sent. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { photoMime, PHOTO_MAX } from '@/lib/cards/phone'

describe('photoMime', () => {
  it('knows JPEG, PNG and WebP', () => {
    expect(photoMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe('image/jpeg')
    expect(photoMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png')
    expect(photoMime(new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('image/webp')
  })
  it('refuses anything else (html, svg, text, empty)', () => {
    expect(photoMime(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull()
    expect(photoMime(new TextEncoder().encode('<html>'))).toBeNull()
    expect(photoMime(new Uint8Array([]))).toBeNull()
    expect(photoMime(new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WAVEfmt '))).toBeNull()
  })
  it('keeps photos small (400 KB)', () => { expect(PHOTO_MAX).toBe(409600) })
})
