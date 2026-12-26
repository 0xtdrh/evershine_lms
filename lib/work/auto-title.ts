/**
 * S933 (owner 15/12): automatic task titles are saved in Arabic («أكّد حصص بكرة مع العائلات (3 جروبات)»). Someone using the
 * system in English sees the kind's English name instead; the part after it (a name, a count) stays as it was saved.
 */
import { autoKind } from './auto-rules'

export function taskTitleIn(title: string, kind: string | null | undefined, lang: 'en' | 'ar'): string {
  if (lang === 'ar' || !kind) return title
  const k = autoKind(kind)
  if (!k || !title.startsWith(k.ar)) return title
  const rest = title.slice(k.ar.length)
    .replace(/\((\d+) [^)]*\)/, '($1)') // «(3 جروبات)» → «(3)»
  return k.en + rest
}
