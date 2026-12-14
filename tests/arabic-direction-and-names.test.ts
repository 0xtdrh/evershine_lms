import fs from 'fs'
import { describe, expect, it } from 'vitest'
import { isLegacyPage } from '@/lib/security/legacy'

/** Final test 14/12: «back» and «next» arrows pointed the English way on Arabic screens, and 69 icon buttons had no name. */
const files: string[] = []
const walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) walk(p); else if (f.name.endsWith('.tsx')) files.push(p) } }
;['app', 'components'].forEach(walk)
const SKIP = /landing|components\/(site|ui|academic)\/|site-preview|^app\/page\.tsx|dashboard\/academic\//
const active = files.filter((f) => !SKIP.test(f) && !isLegacyPage(f.replace(/^app/, '').replace(/\/[^/]+$/, '')))

describe('Arabic screens', () => {
  it('an arrow turns with the reading direction (rtl:rotate-180 / ltr:rotate-180, or chosen by language)', () => {
    const bad: string[] = []
    for (const f of active) {
      const L = fs.readFileSync(f, 'utf8').split('\n')
      L.forEach((l, i) => {
        const at = l.search(/<(ArrowLeft|ArrowRight|ChevronLeft|ChevronRight)\b[^>]*className="/)
        if (at < 0 || /rtl:|ltr:|rotate-90/.test(l)) return
        const pre = l.slice(0, at).trimEnd()
        if (!/[?:]$/.test(pre) && !(pre === '' && /[?:(]$/.test((L[i - 1] ?? '').trim()))) bad.push(`${f}:${i + 1}`)
      })
    }
    expect(bad).toEqual([])
  })
  it('a button that is only a small icon says what it does', () => {
    const bad: string[] = []
    for (const f of active) {
      const s = fs.readFileSync(f, 'utf8')
      for (const m of s.matchAll(/<(Button|button)\b/g)) {
        let d = 0, j = m.index, q: string | null = null
        for (; j < s.length; j++) {
          const c = s[j]
          if (q) { if (c === q) q = null; continue }
          if (c === '"' || c === "'" || c === '`') q = c
          else if (c === '{') d++
          else if (c === '}') d--
          else if (c === '>' && d === 0 && s[j - 1] !== '=') break
        }
        const tag = s.slice(m.index, j)
        if (s[j - 1] === '/' || /aria-label|title=|aria-labelledby|asChild/.test(tag)) continue
        const inner = s.slice(j + 1, s.indexOf(`</${m[1]}>`, j)).trim()
        if (/^<(Trash2|Pencil|ArrowLeft|ArrowRight|ChevronLeft|ChevronRight|Copy|Plus|Printer|X|Unlink|ScanLine) className="[^"]*" \/>$/.test(inner)) bad.push(`${f}:${s.slice(0, m.index).split('\n').length}`)
      }
    }
    expect(bad).toEqual([])
  })
  it('a date on a screen is never the raw 2026-12-14', () => {
    const bad: string[] = []
    for (const f of active) fs.readFileSync(f, 'utf8').split('\n').forEach((l, n) => {
      // a «{…slice(0, 10)}» that is shown (not a value of a date box, not sent to the server)
      if (/(>|\s|\$)\{[\w.!?]+\.slice\(0, 10\)\}/.test(l) && !l.includes('slice(0, 10)}T') && !/(value|href|min|max|key|body|queryKey)=?[:=]?\s*\{?[`{(]?[^>]*\.slice\(0, 10\)/.test(l)) bad.push(`${f}:${n + 1}`)
    })
    expect(bad).toEqual([])
  })
  it('a menu that opens under a button follows the language (end-0, never right-0): the bell was half off the screen in Arabic', () => {
    const bad: string[] = []
    for (const f of active) fs.readFileSync(f, 'utf8').split('\n').forEach((l, n) => {
      if (/\babsolute\b/.test(l) && /\b(right|left)-0\b/.test(l) && /\btop-full\b/.test(l)) bad.push(`${f}:${n + 1}`)
    })
    expect(bad).toEqual([])
  })
})
