import { execSync } from 'child_process'
import { readFileSync, existsSync } from 'fs'
import { describe, expect, it } from 'vitest'

/** 14/12: «\b» saved as a real backspace character inside a regex: it never matched and «level report» stayed English for parents. */
describe('source files', () => {
  it('hold no hidden control characters', () => {
    const files = execSync('git ls-files -- app components lib hooks scripts prisma', { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\n').filter((f) => /\.(ts|tsx|js|mjs|cjs|css|sh|prisma)$/.test(f) && existsSync(f))
    expect(files.length).toBeGreaterThan(500)
    // eslint-disable-next-line no-control-regex
    expect(files.filter((f) => /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(readFileSync(f, 'utf8')))).toEqual([])
  })
})
