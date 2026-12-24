/**
 * The inventor's journey (2026-11-10, owner): the islands map, the details of each level, the title, the timeline.
 * Pure, tests in tests/profile-journey.test.ts. Money never appears here.
 */

/** Stars of a finished level from its final result: 90+ = 3, 75+ = 2, passed = 1, not final yet = 0. */
export function levelStars(r: { finalScore: number | null; passed: boolean | null }): number {
  if (r.passed !== true || r.finalScore == null) return 0
  return r.finalScore >= 90 ? 3 : r.finalScore >= 75 ? 2 : 1
}

/** The title on the cover grows with the levels finished. */
export function inventorTitle(levelsDone: number) {
  if (levelsDone >= 6) return { en: 'Expert inventor', ar: 'مخترع خبير' }
  if (levelsDone >= 3) return { en: 'Innovator', ar: 'مبتكر' }
  if (levelsDone >= 1) return { en: 'Young engineer', ar: 'مهندس صغير' }
  return { en: 'New inventor', ar: 'مخترع مبتدئ' }
}

/** What is still left in the current level. */
export function whatIsLeft(i: { totalSessions: number; heldSessions: number; homeworkSet: number; homeworkHanded: number; resultFinal: boolean }) {
  return {
    sessions: Math.max(0, i.totalSessions - i.heldSessions),
    homework: Math.max(0, i.homeworkSet - i.homeworkHanded),
    finalResult: !i.resultFinal,
  }
}

export interface TimelineEvent { at: string; kind: 'JOINED' | 'LEVEL_STARTED' | 'LEVEL_DONE' | 'CERTIFICATE' | 'PROJECT' | 'STAMP' | 'NOVA' | 'DAILY' | 'COMMUNITY'; en: string; ar: string }

/** S2062: the moments a child's Nova total passed each rank (points oldest first; the first rank = 0 is not a moment) */
export function rankMoments(points: { xp: number; at: string }[], ranks: { from: number; nameEn: string; nameAr: string }[]): TimelineEvent[] {
  const steps = [...ranks].filter((r) => r.from > 0).sort((a, b) => a.from - b.from)
  const out: TimelineEvent[] = []
  let total = 0, i = 0
  for (const p of [...points].sort((a, b) => a.at.localeCompare(b.at))) {
    total += p.xp
    while (i < steps.length && total >= steps[i].from) { out.push({ at: p.at, kind: 'NOVA', en: `Nova rank: ${steps[i].nameEn}`, ar: `رتبة نوفا: ${steps[i].nameAr}` }); i++ }
  }
  return out
}

/** S2062: brain gym moments — the first game day, then 10 / 30 / 100 days played (days = YYYY-MM-DD, any order, repeats fine) */
export const DAILY_MILESTONES = [10, 30, 100] as const
export function dailyMoments(days: string[]): TimelineEvent[] {
  const d = [...new Set(days)].sort()
  if (!d.length) return []
  const out: TimelineEvent[] = [{ at: `${d[0]}T12:00:00.000Z`, kind: 'DAILY', en: 'First brain gym game', ar: 'أول لعبة في جيم المخ' }]
  for (const n of DAILY_MILESTONES) if (d.length >= n) out.push({ at: `${d[n - 1]}T12:00:00.000Z`, kind: 'DAILY', en: `${n} days of brain gym`, ar: `${n} ${n === 10 ? 'أيام' : 'يوم'} جيم المخ` })
  return out
}

/** Oldest first; the same event is kept once. */
export function timeline(events: TimelineEvent[], limit = 40): TimelineEvent[] {
  const seen = new Set<string>()
  return events
    .filter((e) => e.at && !Number.isNaN(new Date(e.at).getTime()))
    .sort((a, b) => a.at.localeCompare(b.at))
    .filter((e) => { const k = `${e.kind}|${e.en}|${e.at.slice(0, 10)}`; if (seen.has(k)) return false; seen.add(k); return true })
    .slice(-limit)
}

export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null)

/** The map's look by age (owner 2026-11-10): young = big stations, few words; older = calmer, numbers shown. */
export type MapLook = 'YOUNG' | 'MIDDLE' | 'OLDER'
export const YOUNG_UNTIL = 8
export function mapLook(age: number | null, olderAge: number): MapLook {
  if (age == null || !Number.isFinite(age)) return 'MIDDLE'
  if (age <= YOUNG_UNTIL) return 'YOUNG'
  return age >= olderAge ? 'OLDER' : 'MIDDLE'
}
