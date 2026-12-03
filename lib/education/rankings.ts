/**
 * Owner 4/12 — student rankings for the TEAM only (students / parents never see a ranking). Pure. Tests: tests/education-rankings.test.ts.
 *  TOP · SUPPORT (lowest first) · IMPROVED (score now − before) · COMEBACK (needed support before, normal / excellent now)
 *  ATTENDANCE / HOMEWORK / QUIZ / RATING (one part) · STREAK (longest run of sessions without an absence) · STAMPS (passport)
 *  STAR — «star of the month» per branch: the most improved student of each branch (at least 5 points better).
 */
import type { Tier } from './rules'

export const RANK_KINDS = ['TOP', 'SUPPORT', 'IMPROVED', 'COMEBACK', 'ATTENDANCE', 'HOMEWORK', 'QUIZ', 'RATING', 'STREAK', 'STAMPS', 'STAR'] as const
export type RankKind = (typeof RANK_KINDS)[number]

export interface RankRow {
  studentId: string; name: string; campusId: string | null; campus: string; group: string
  score: number | null; before: number | null; tier: Tier; tierBefore: Tier
  parts: { attendance: number | null; homework: number | null; quiz: number | null; rating: number | null }
  streak: number; stamps: number
}
export const STAR_MIN_GAIN = 5

/** Longest run of PRESENT / LATE in a row (dates in order; EXCUSED and ABSENT break it). */
export function longestStreak(statuses: string[]): number {
  let best = 0, run = 0
  for (const s of statuses) { if (s === 'PRESENT' || s === 'LATE') { run++; best = Math.max(best, run) } else run = 0 }
  return best
}

const gain = (r: RankRow) => (r.score !== null && r.before !== null ? r.score - r.before : null)

/** The value a ranking sorts by (null = not in this ranking). */
export function rankValue(r: RankRow, k: RankKind): number | null {
  switch (k) {
    case 'TOP': return r.score
    case 'SUPPORT': return r.score === null ? null : -r.score
    case 'IMPROVED': case 'STAR': { const g = gain(r); return g !== null && g > 0 ? g : null }
    case 'COMEBACK': return r.tierBefore === 'SUPPORT' && (r.tier === 'NORMAL' || r.tier === 'EXCELLENT') ? gain(r) ?? 0 : null
    case 'ATTENDANCE': return r.parts.attendance
    case 'HOMEWORK': return r.parts.homework
    case 'QUIZ': return r.parts.quiz
    case 'RATING': return r.parts.rating
    case 'STREAK': return r.streak > 0 ? r.streak : null
    case 'STAMPS': return r.stamps > 0 ? r.stamps : null
  }
}

/** One ranking: highest first (SUPPORT = lowest score first); ties by name. STAR = the best of each branch (gain ≥ 5). */
export function rank(rows: RankRow[], k: RankKind, limit = 10): (RankRow & { value: number; place: number })[] {
  const scored = rows.map((r) => ({ ...r, value: rankValue(r, k) })).filter((r): r is RankRow & { value: number } => r.value !== null)
  scored.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
  let out = scored
  if (k === 'STAR') {
    const seen = new Set<string>()
    out = scored.filter((r) => r.value >= STAR_MIN_GAIN && r.campusId && !seen.has(r.campusId) && (seen.add(r.campusId), true))
  }
  return out.slice(0, Math.max(1, Math.min(limit, 500))).map((r, i) => ({ ...r, value: k === 'SUPPORT' ? -r.value : r.value, place: i + 1 }))
}
