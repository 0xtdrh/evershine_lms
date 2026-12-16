import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// test 16/12: the invoice PDF used raw html2canvas and always failed on Tailwind's oklch colours.
// Only the safe wrapper (and lib/pdf.ts, which patches colours itself) may import html2canvas.
const ALLOWED = new Set(['lib/html2canvas-safe.ts', 'lib/pdf.ts'])

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n.startsWith('.')) continue
    const p = join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(n)) out.push(p.replace(/\\/g, '/'))
  }
  return out
}

describe('html2canvas is only used through the safe wrapper', () => {
  it('no screen imports html2canvas directly', () => {
    const bad = ['app', 'components', 'lib'].flatMap((d) => walk(d))
      .filter((f) => !ALLOWED.has(f))
      .filter((f) => /from 'html2canvas'|import\('html2canvas'\)/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })
})
