/**
 * NV22 (22/12): a public page that writes L('en', 'ar') needs a language provider (I18nProvider / AuthI18n) in the page
 * itself or in one of its layouts — without it the page always shows English and React throws a hydration error
 * (/gym had none). Pages under app/dashboard get it from the dashboard layout.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname, relative, sep } from 'node:path'

const APP = join(process.cwd(), 'app')
const PROVIDER = /I18nProvider|AuthI18n/

function pages(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) { if (f !== 'api' && f !== 'dashboard') pages(p, out) }
    else if (f === 'page.tsx') out.push(p)
  }
  return out
}

function hasProvider(page: string): boolean {
  if (PROVIDER.test(readFileSync(page, 'utf8'))) return true
  for (let d = dirname(page); d.startsWith(APP); d = dirname(d)) {
    const l = join(d, 'layout.tsx')
    if (d !== APP && existsSync(l) && PROVIDER.test(readFileSync(l, 'utf8'))) return true
    if (d === APP) break
  }
  return false
}

describe('public pages: L() needs a language provider', () => {
  it('every public page that uses L() has I18nProvider / AuthI18n in the page or a layout above it', () => {
    const missing = pages(APP)
      .filter((p) => /\bL\(\s*['`"]/.test(readFileSync(p, 'utf8')))
      .filter((p) => !hasProvider(p))
      .map((p) => relative(APP, p).split(sep).join('/'))
    expect(missing).toEqual([])
  })
})
