import { describe, expect, it } from 'vitest'
import { bytesMatchType } from '@/lib/staff/hr-rules'

const b = (...xs: number[]) => Uint8Array.from(xs)

describe('security review 2: staff papers are what they claim', () => {
  it('accepts real file starts', () => {
    expect(bytesMatchType('image/jpeg', b(0xff, 0xd8, 0xff, 0xe0))).toBe(true)
    expect(bytesMatchType('image/png', b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe(true)
    expect(bytesMatchType('image/webp', Uint8Array.from(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')))).toBe(true)
    expect(bytesMatchType('application/pdf', Uint8Array.from(Buffer.from('%PDF-1.7\n')))).toBe(true)
  })
  it('refuses a page or another file dressed as one', () => {
    expect(bytesMatchType('image/png', Uint8Array.from(Buffer.from('<html><script>')))).toBe(false)
    expect(bytesMatchType('application/pdf', b(0xff, 0xd8, 0xff))).toBe(false)
    expect(bytesMatchType('text/html', Uint8Array.from(Buffer.from('%PDF-')))).toBe(false)
    expect(bytesMatchType('image/jpeg', b())).toBe(false)
  })
})
