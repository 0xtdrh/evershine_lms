import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// night 25/12: in dark mode the light greys become dark ones, so «text-slate-100» on a surface that is always dark (the box of a
// student's code, the instructor's welcome card) was black on black. On such a surface write «text-white/90».
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []))

describe('dark theme: text on an always-dark surface', () => {
  it('no text-slate-50 / 100 anywhere (dark: forms are fine)', () => {
    const bad = ['app', 'components'].flatMap(files).filter((f) => /(?<![:\w-])text-(slate|gray|zinc|neutral|stone)-(50|100)\b/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })
})
