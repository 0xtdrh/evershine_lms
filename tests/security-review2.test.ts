/** Security review 2 (9/12): small guards found in the review. */
import { describe, expect, it } from 'vitest'
import { isSafeFormLink } from '@/lib/forms/rules'

describe('form consent link (shown on the public form)', () => {
  it('takes https:// links and our own pages', () => {
    for (const v of ['https://technova.example/terms', '/policies/terms', '', null, undefined]) expect(isSafeFormLink(v)).toBe(true)
  })
  it('refuses links that could run code or leave the site sneakily', () => {
    for (const v of ['javascript:alert(1)', 'JAVASCRIPT:x', 'data:text/html,x', 'http://plain.example', '//evil.example', '/' + String.fromCharCode(92) + 'evil.example', 'https://a b']) expect(isSafeFormLink(v)).toBe(false)
  })
})

import { clientIpFrom } from '@/lib/http/client-ip'
const H = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null })
describe('client IP for limits', () => {
  it('takes the address our own proxy added, not the one the visitor typed first', () => {
    expect(clientIpFrom(H({ 'x-forwarded-for': '1.2.3.4' }))).toBe('1.2.3.4')
    expect(clientIpFrom(H({ 'x-forwarded-for': '6.6.6.6, 41.33.1.2' }))).toBe('41.33.1.2')
    expect(clientIpFrom(H({ 'x-real-ip': '9.9.9.9' }))).toBe('9.9.9.9')
    expect(clientIpFrom(H({}))).toBeNull()
  })
  it('more trusted proxies in front (CLIENT_IP_HOPS)', () => {
    process.env.CLIENT_IP_HOPS = '2'
    expect(clientIpFrom(H({ 'x-forwarded-for': '6.6.6.6, 41.33.1.2, 10.0.0.1' }))).toBe('41.33.1.2')
    delete process.env.CLIENT_IP_HOPS
  })
})
