import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** S2542 (25/12): the page header's main action sits in a fixed bar above the phone menu. A page that did not keep room for it
 *  hid its last buttons for good — on Invoices, «Collect» of a single result could not be pressed at all. */
const files = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = join(d, f)
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : []
})

describe('a page with a phone action bar keeps room under its content (S2542)', () => {
  const pages = [...files('app'), ...files('components')]
    .map((p) => ({ p: p.replace(/\\/g, '/'), s: readFileSync(p, 'utf8') }))
    .filter(({ s }) => [...s.matchAll(/<PageHeader\b/g)].some((m) => /\bprimary=/.test(s.slice(m.index, m.index + 900))))
  it('finds the pages', () => expect(pages.length).toBeGreaterThan(10))
  it.each(pages.map(({ p, s }) => [p, s] as const))('%s', (_p, s) => {
    expect(/phoneBar|\bpb-(24|28|32)\b/.test(s)).toBe(true)
  })
})
