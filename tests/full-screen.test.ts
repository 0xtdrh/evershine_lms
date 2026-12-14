import fs from 'fs'
import { execSync } from 'child_process'
import { describe, expect, it } from 'vitest'
import { FULL_PAGE } from '@/hooks/use-full-screen'

const files = execSync('git ls-files components app', { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.tsx') && !f.includes('landing'))

describe('full screen of a lesson box (final test 14/12)', () => {
  it('has a second way for a phone without full screen for a box (iPhone)', () => {
    for (const f of ['components/curriculum/HtmlFrame.tsx', 'components/videos/ProtectedPlayer.tsx']) {
      const s = fs.readFileSync(f, 'utf8')
      expect(s, f).toContain('useFullScreen(box)')
      expect(s, f).toContain('FULL_PAGE')
    }
    expect(FULL_PAGE).toContain('fixed')
    expect(FULL_PAGE).not.toMatch(/\brelative\b/)
  })
  it('«relative» never stands with a «fixed» that comes and goes: relative wins and the box stays in its place', () => {
    const bad: string[] = []
    for (const f of files) fs.readFileSync(f, 'utf8').split('\n').forEach((l, n) => {
      if (/className=\{`[^`$]*(?<![:\w-])relative\b[^`$]*\$\{[^}]*(['"` ])(fixed inset-0|FULL_PAGE)/.test(l)) bad.push(`${f}:${n + 1}`)
    })
    expect(bad).toEqual([])
  })
})
