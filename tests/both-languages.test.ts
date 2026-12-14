import fs from 'fs'
import { describe, expect, it } from 'vitest'
import { isLegacyPage } from '@/lib/security/legacy'

/**
 * Final test 14/12: rare states (a delete question, an empty list, a small icon) still spoke English only. Every sentence of an
 * active screen goes through L('en', 'ar'). The words below are the same in both languages, names of the other-language box in
 * an editor, or the printed documents that are bilingual / English on purpose.
 */
const SKIP = /landing|site-preview|^app\/page\.tsx|components\/site|components\/ui\/|dashboard\/academic\/|dashboard\/admin\/page|components\/academic\/(?!AcademicScopeFilters|CampusBatchHouseFields)|export-smoke|components\/student\/|ExportTemplate|StudentPromotion|StudentAdminToolbar|AdminGuidelinesOverlay|dashboard\/policies|dashboard\/documents|components\/documents|components\/cards\/IdCard|features\/guardian\/FeePaymentDialog|ArcLineBrand/
const SAME = /^(Excel|Promise|Python|Arduino|LMS|Emoji|Ctrl K|Tech|Nova|TechNova|One-to-One|English|(Title|Text) \(English\)|MM-DD|TN[-/].*|NILE-.*|STEM · .*|Ahmed Mohamed Ali Hassan|[A-Z ·-]+ · [\u0600-\u06FF ]+|.*[\u0600-\u06FF].*)$/

function scan() {
  const files: string[] = []
  const walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) walk(p); else if (f.name.endsWith('.tsx')) files.push(p) } }
  ;['app', 'components'].forEach(walk)
  const bad: string[] = []
  for (const f of files) {
    if (SKIP.test(f) || isLegacyPage(f.replace(/^app/, '').replace(/\/[^/]+$/, ''))) continue
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, n) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return
      const t = line.replace(/(L|pick)\((['`]).*?\2, /g, '$1(')
      const hits: string[] = []
      for (const m of t.matchAll(/>\s*([A-Z][a-zA-Z]+(?: [a-zA-Z]+)+[^<>{}]*|[A-Z][a-z]{3,})\s*(?:<|\{)/g)) hits.push(m[1].trim())
      for (const m of t.matchAll(/(?:title|placeholder|label|aria-label|description)="([A-Z][a-zA-Z]+[^"]*)"/g)) hits.push(m[1])
      for (const m of t.matchAll(/(?:notify\.\w+|toast\.\w+|\bask)\(\s*['`]([A-Z][^'`]+)/g)) hits.push(m[1])
      for (const h of hits) if (!SAME.test(h)) bad.push(`${f}:${n + 1} ${h}`)
    })
  }
  return bad
}

describe('every sentence on an active screen is in both languages', () => {
  it('no English-only text, hint, question or message', () => expect(scan()).toEqual([]))
})
