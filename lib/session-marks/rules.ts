/**
 * S2478–S2491 (owner 24/12, from the Nova Explorers chat) — session marks + the child's face. Pure rules.
 *  - each curriculum session has up to 3 marks (AR + EN, optional note, optional skill link);
 *  - a mark is ✓ (the child did it alone) or empty (we follow it up next time) — never a grade, never a ranking;
 *  - the face (HAPPY / OK / SAD, optional) is the CHILD's opinion of the session, kept apart from the parents' faces;
 *  - NO automatic skill score from marks until the owner approves a method (docs/design-session-marks.md).
 * Tests: tests/session-marks.test.ts.
 */
export interface SessionMark { key: string; ar: string; en: string; noteAr?: string; noteEn?: string; skillId?: string | null }
export const MAX_MARKS = 3
export const FACES = ['HAPPY', 'OK', 'SAD'] as const
export type Face = (typeof FACES)[number]
export const FACE_EMOJI: Record<Face, string> = { HAPPY: '😀', OK: '😐', SAD: '😕' }

const KEY = /^[a-z0-9_]{2,40}$/
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Cleans what an editor sends: at most 3, a key each (unique, a–z 0–9 _), Arabic + English text needed. */
export function cleanMarks(raw: unknown): { marks: SessionMark[]; problem: string | null } {
  if (raw == null) return { marks: [], problem: null }
  if (!Array.isArray(raw)) return { marks: [], problem: 'Marks must be a list · العلامات لازم تبقى قايمة' }
  if (raw.length > MAX_MARKS) return { marks: [], problem: `At most ${MAX_MARKS} marks a session · ${MAX_MARKS} علامات بالكتير للحصة` }
  const out: SessionMark[] = []
  for (const r of raw as Record<string, unknown>[]) {
    const key = txt(r?.key, 40).toLowerCase()
    const ar = txt(r?.ar, 80), en = txt(r?.en, 80)
    if (!KEY.test(key)) return { marks: [], problem: 'Each mark needs a short key (a–z, 0–9, _) · كل علامة محتاجة مفتاح قصير بالإنجليزي' }
    if (!ar || !en) return { marks: [], problem: 'Each mark needs Arabic and English text · كل علامة محتاجة نص عربي وإنجليزي' }
    if (out.some((m) => m.key === key)) return { marks: [], problem: 'Two marks have the same key · علامتين ليهم نفس المفتاح' }
    const m: SessionMark = { key, ar, en }
    const na = txt(r?.noteAr, 200), ne = txt(r?.noteEn, 200)
    if (na) m.noteAr = na
    if (ne) m.noteEn = ne
    const sk = txt(r?.skillId, 40)
    m.skillId = sk || null
    out.push(m)
  }
  return { marks: out, problem: null }
}

/** Reads stored marks safely (bad rows dropped). */
export function readMarks(raw: unknown): SessionMark[] {
  if (!Array.isArray(raw)) return []
  return (raw as SessionMark[]).filter((m) => m && typeof m.key === 'string' && typeof m.ar === 'string').slice(0, MAX_MARKS)
}

/** The ticks a teacher may save: only keys of this session's marks, each once. */
export function cleanTicks(raw: unknown, marks: SessionMark[]): string[] {
  if (!Array.isArray(raw)) return []
  const keys = new Set(marks.map((m) => m.key))
  return [...new Set((raw as unknown[]).filter((k): k is string => typeof k === 'string' && keys.has(k)))]
}
export const cleanFace = (v: unknown): Face | null => (FACES as readonly string[]).includes(v as string) ? (v as Face) : null

/** S2481: all the marks of the session done alone (a session with no marks never makes a star). */
export const isSessionStar = (ticks: string[], marks: SessionMark[]) => marks.length > 0 && marks.every((m) => ticks.includes(m.key))

/** S2481: N stars in a row — `history` = the child's last sessions of the group, newest first, each true when a star. */
export const starStreak = (history: boolean[]) => { let n = 0; for (const h of history) { if (!h) break; n++ } return n }
export const STREAK_FOR_BIG_STAR = 4

/** S2483: the parent's line — only what the child DID (never the empty ones, never the face). '' = nothing to say.
 *  `day` = the session's day in words when it is told on a later day (then it must not say «today»). */
export function parentLine(ticks: string[], marks: SessionMark[], ar: boolean, day?: string): string {
  const done = marks.filter((m) => ticks.includes(m.key)).map((m) => (ar ? m.ar : m.en))
  if (!done.length) return ''
  const list = done.length === 1 ? done[0] : `${done.slice(0, -1).join(ar ? '، ' : ', ')} ${ar ? 'و' : 'and '}${done[done.length - 1]}`
  return `${day ?? (ar ? 'النهارده' : 'Today')}: ${list} 👏`
}

/** S2650: a percentage of the children's faces is shown only from 3 DIFFERENT children — with fewer, it would tell one child's answer. */
export const MIN_FACE_CHILDREN = 3
export function facesShare(rows: { studentId: string; face: string | null }[], face: string): number | null {
  const f = rows.filter((r) => r.face)
  if (new Set(f.map((r) => r.studentId)).size < MIN_FACE_CHILDREN) return null
  return Math.round((f.filter((r) => r.face === face).length / f.length) * 100)
}

/** S2485: a mark left empty in BOTH of the child's last two sessions that had it → «focus on it» for the teacher. */
export function focusKeys(last: { ticks: string[]; marks: SessionMark[] }[]): string[] {
  if (last.length < 2) return []
  const [a, b] = last
  return a.marks.filter((m) => !a.ticks.includes(m.key) && b.marks.some((x) => x.key === m.key) && !b.ticks.includes(m.key)).map((m) => m.key)
}

/** S2486: SAD three sessions in a row (newest first; an empty face breaks the row). */
export const sadInARow = (faces: (string | null)[], n = 3) => faces.length >= n && faces.slice(0, n).every((f) => f === 'SAD')

/** S2487: most children of a session did not like it — at least 3 faces given and more than half SAD. */
export const sessionDisliked = (faces: (string | null)[]) => { const given = faces.filter(Boolean); return given.length >= 3 && given.filter((f) => f === 'SAD').length * 2 > given.length }

/** S2482 / S2484: share of marks done alone (0–100, null = no marks). Information only, never pass / fail. */
export function marksShare(rows: { ticks: string[]; marks: SessionMark[] }[]): { done: number; total: number; pct: number | null } {
  const total = rows.reduce((s, r) => s + r.marks.length, 0)
  const done = rows.reduce((s, r) => s + r.marks.filter((m) => r.ticks.includes(m.key)).length, 0)
  return { done, total, pct: total ? Math.round((done / total) * 100) : null }
}
