/**
 * Phase 3 item 10-ب (owner 28/11) — education statistics, pure rules. Tests: tests/education-stats.test.ts.
 * A student's level now = one score out of 100 from what we already measure:
 *   attendance % (present + late, owner 24/10) · homework % · quiz % · instructor rating of the student (level results, 0–100)
 * Missing parts are left out and the weights of the rest are scaled up (a student with no quizzes yet is not punished).
 * Tiers: EXCELLENT ≥ 85 · NORMAL · SUPPORT < 60 — and always SUPPORT when attendance is under 60% (a child who does not come
 * needs a call first, whatever the marks say). All numbers are settings (AppSetting `education.stats`).
 */

export interface EduSettings { weights: { attendance: number; homework: number; quiz: number; rating: number }; excellentFrom: number; supportBelow: number; attendanceFloor: number; minParts: number }
export const DEFAULT_EDU: EduSettings = { weights: { attendance: 30, homework: 25, quiz: 25, rating: 20 }, excellentFrom: 85, supportBelow: 60, attendanceFloor: 60, minParts: 2 }

export function cleanEduSettings(raw: unknown): EduSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const w = (r.weights && typeof r.weights === 'object' ? r.weights : {}) as Record<string, unknown>
  const n = (v: unknown, d: number, lo = 0, hi = 100) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : d }
  const weights = { attendance: n(w.attendance, DEFAULT_EDU.weights.attendance), homework: n(w.homework, DEFAULT_EDU.weights.homework), quiz: n(w.quiz, DEFAULT_EDU.weights.quiz), rating: n(w.rating, DEFAULT_EDU.weights.rating) }
  const excellentFrom = n(r.excellentFrom, DEFAULT_EDU.excellentFrom, 50, 100)
  let supportBelow = n(r.supportBelow, DEFAULT_EDU.supportBelow, 1, 99)
  if (supportBelow >= excellentFrom) supportBelow = Math.max(1, excellentFrom - 1)
  return { weights: Object.values(weights).some((x) => x > 0) ? weights : DEFAULT_EDU.weights, excellentFrom, supportBelow, attendanceFloor: n(r.attendanceFloor, DEFAULT_EDU.attendanceFloor), minParts: n(r.minParts, DEFAULT_EDU.minParts, 1, 4) }
}

export interface Parts { attendance: number | null; homework: number | null; quiz: number | null; rating: number | null }
export type Tier = 'EXCELLENT' | 'NORMAL' | 'SUPPORT' | 'NEW'

/** One score out of 100 (null = not enough measured yet: fewer than `minParts` parts). */
export function studentScore(p: Parts, s: EduSettings = DEFAULT_EDU): number | null {
  let sum = 0, weight = 0, parts = 0
  for (const k of ['attendance', 'homework', 'quiz', 'rating'] as const) {
    const v = p[k]
    if (v === null || v === undefined || !Number.isFinite(v) || s.weights[k] <= 0) continue // weight 0 = this part is not counted (owner 4/12)
    parts++
    sum += Math.max(0, Math.min(100, v)) * s.weights[k]; weight += s.weights[k]
  }
  if (parts < s.minParts || weight === 0) return null
  return Math.round(sum / weight)
}

/** The tier; NEW = not enough measured yet. Low attendance always means SUPPORT. */
export function tierOf(p: Parts, s: EduSettings = DEFAULT_EDU): { tier: Tier; score: number | null; why: string[] } {
  const score = studentScore(p, s)
  const why: string[] = []
  if (p.attendance !== null && p.attendance < s.attendanceFloor) why.push('ATTENDANCE')
  if (score === null) return { tier: why.length ? 'SUPPORT' : 'NEW', score, why }
  if (p.homework !== null && p.homework < s.supportBelow) why.push('HOMEWORK')
  if (p.quiz !== null && p.quiz < s.supportBelow) why.push('QUIZ')
  if (why.includes('ATTENDANCE') || score < s.supportBelow) return { tier: 'SUPPORT', score, why }
  return { tier: score >= s.excellentFrom ? 'EXCELLENT' : 'NORMAL', score, why }
}

/** Counts and % per tier (NEW left out of the %). */
export function tierSummary(rows: { tier: Tier }[]) {
  const c = { EXCELLENT: 0, NORMAL: 0, SUPPORT: 0, NEW: 0 }
  for (const r of rows) c[r.tier]++
  const measured = c.EXCELLENT + c.NORMAL + c.SUPPORT
  const pct = (n: number) => (measured ? Math.round((n / measured) * 100) : null)
  return { ...c, measured, pctExcellent: pct(c.EXCELLENT), pctNormal: pct(c.NORMAL), pctSupport: pct(c.SUPPORT) }
}

/** Month-by-month change of one student's score (for «تطور الطالب شهر بشهر»): +n / −n from the month before. */
export function monthTrend(months: { ym: string; score: number | null }[]): { ym: string; score: number | null; change: number | null }[] {
  const sorted = [...months].sort((a, b) => a.ym.localeCompare(b.ym))
  let prev: number | null = null
  return sorted.map((m) => { const change = m.score !== null && prev !== null ? m.score - prev : null; if (m.score !== null) prev = m.score; return { ...m, change } })
}
