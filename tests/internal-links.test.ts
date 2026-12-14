/**
 * Every link inside the system points at a page that exists (14/12: an instructor's name on the branch page and the parents
 * in the data check opened «page not found»).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '..')
const walk = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))

describe('links inside the system', () => {
  it('open a page that exists', () => {
    const app = walk('app')
    const pages = app.filter((f) => /\/(page\.tsx|route\.ts)$/.test(f)).map((f) => f.replace(/^app/, '').replace(/\/(page\.tsx|route\.ts)$/, '').replace(/\/\([^)]+\)/g, ''))
      .map((p) => new RegExp(`^${p.split('/').map((s) => (/^\[/.test(s) ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}$`))
    const bad: string[] = []
    for (const f of [...app, ...walk('components'), ...walk('lib')].filter((x) => /\.tsx?$/.test(x))) {
      for (const m of readFileSync(join(root, f), 'utf8').matchAll(/[`'"](\/dashboard(?:\/[^`'"\s?#]*)?)(?=[`'"?#])/g)) {
        const url = m[1].replace(/\$\{[^}]*\}/g, 'X').replace(/\/$/, '')
        if (!pages.some((p) => p.test(url))) bad.push(`${f}: ${m[1]}`)
      }
    }
    expect(bad).toEqual([])
  })
})
