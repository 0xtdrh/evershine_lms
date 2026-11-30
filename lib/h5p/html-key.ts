/**
 * S108 (owner 30/11 «هل رفع ملف HTML كدرس يكون آمن برضه؟»): the answer key of an HTML lesson file stays on the server.
 * doc-builder decks mark each option button `data-ok="1"` (right) / `data-ok="0"` (wrong). For a STUDENT the file is
 * served with every mark replaced by `data-ok="?" data-tnk="<n>"`; when he taps an option the bridge asks the server
 * (POST /api/h5p/check), which records the FIRST answer of that question and only then tells the file whether it was
 * right (and which option is right) so the deck shows its colours as before. The score is counted by the server.
 * Pure (tests/html-key.test.ts).
 */

export interface KeyOption { k: number; ok: boolean; group: string }

const OK_RE = /data-ok\s*=\s*(["']?)([01])\1/gi
const QTEXT_RE = /class\s*=\s*["'][^"']*\bqtext\b/gi
const SLIDE_RE = /class\s*=\s*["'](?:[^"']*\s)?slide(?:\s[^"']*)?["']/gi

const positions = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m.index ?? 0)
/** how many of `list` come before `at` */
const before = (list: number[], at: number) => { let n = 0; for (const p of list) { if (p < at) n++; else break } return n }

/**
 * Every option button in document order: its number, whether it is right, and its question («group»): the question
 * text (.qtext) before it, else the slide it is on, else one question for the whole file.
 */
export function keyOf(html: string): KeyOption[] {
  const q = positions(html, QTEXT_RE), sl = positions(html, SLIDE_RE)
  return [...html.matchAll(OK_RE)].map((m, k) => {
    const at = m.index ?? 0
    const group = q.length ? `q${before(q, at)}` : sl.length ? `s${before(sl, at)}` : 'q1'
    return { k, ok: m[2] === '1', group }
  })
}

/** the file as a student gets it: no right / wrong marks, only numbers */
export function hideKeys(html: string): string {
  let k = 0
  return html.replace(OK_RE, () => `data-ok="?" data-tnk="${k++}"`)
}

/** the questions of a file and how many (groups that have at least one option) */
export function keyGroups(key: KeyOption[]): string[] {
  return [...new Set(key.map((o) => o.group))]
}

/** the verdict for one tapped option + the right option(s) of its question (sent only after the answer is recorded) */
export function verdict(key: KeyOption[], k: number): { group: string; ok: boolean; right: number[] } | null {
  const o = key.find((x) => x.k === k)
  if (!o) return null
  return { group: o.group, ok: o.ok, right: key.filter((x) => x.group === o.group && x.ok).map((x) => x.k) }
}
