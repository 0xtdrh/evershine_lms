import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'

// S2659: a shade that does not exist (slate-850) gives no colour at all, and in dark mode the words could not be read.
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []))
const SHADE = /-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(\d+)\b/g
const REAL = new Set(['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'])

describe('Tailwind colours', () => {
  it('every shade in the screens exists', () => {
    const bad = ['app', 'components', 'lib'].flatMap(files).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(SHADE)].filter((m) => !REAL.has(m[1])).map((m) => `${f}: ${m[0].slice(1)}`))
    expect(bad).toEqual([])
  })
})
