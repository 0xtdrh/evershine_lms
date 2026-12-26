/**
 * NV03 (22/12): the Nova Daily card stayed light in dark mode on the local copies — new colours (from-sky-50…) had no dark
 * rule because the generator was not re-run (Vercel runs it in `npm run build`, start-local does not). This fails when the
 * saved app/dark-theme.generated.css is older than the code: run `node scripts/generate-dark-theme.mjs` and commit it.
 */
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('dark theme file is fresh', () => {
  it('a new run gives the saved file', () => {
    const out = join(mkdtempSync(join(tmpdir(), 'tn-dark-')), 'dark.css')
    execFileSync(process.execPath, ['scripts/generate-dark-theme.mjs'], { env: { ...process.env, DARK_THEME_OUT: out }, stdio: 'ignore' })
    const norm = (s: string) => s.replace(/\r\n/g, '\n')
    expect(norm(readFileSync(out, 'utf8')) === norm(readFileSync('app/dark-theme.generated.css', 'utf8')), 'run: node scripts/generate-dark-theme.mjs').toBe(true)
  }, 60_000)
})
