import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { waHref } from '@/lib/ui/whatsapp'

describe('S1381: one way to open WhatsApp', () => {
  it('builds the international number', () => {
    expect(waHref('01012345678')).toBe('https://wa.me/201012345678')
    expect(waHref('+20 101 234 5678')).toBe('https://wa.me/201012345678')
    expect(waHref('00201012345678')).toBe('https://wa.me/201012345678')
    expect(waHref('+44 7700 900123', 'أهلاً')).toBe('https://wa.me/447700900123?text=' + encodeURIComponent('أهلاً'))
  })
  it('no screen turns a mobile into a WhatsApp number by itself', () => {
    const bad: string[] = []
    const walk = (d: string) => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.tsx?$/.test(f.name) && !/landing|site[\\/]SiteHome/.test(p) && /wa\.me\/2?\$\{[\w.!]+\.replace\(/.test(readFileSync(p, 'utf8'))) bad.push(p) } }
    walk('app'); walk('components')
    expect(bad).toEqual([])
  })
})
