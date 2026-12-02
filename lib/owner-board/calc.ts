/**
 * S143 «Owner board» (owner 2/12) — pure rules: the 10 numbers that matter, each with its target, the change against the
 * month before (an arrow and a colour) and a plain «good / watch / bad» tone. The numbers themselves come from the
 * systems already built (business growth p14, family care 6-5, registration, guarantee, renewals) — see ./engine.ts.
 * A running month is compared fairly: counts of the month so far are compared with the same part of last month.
 * Tests: tests/owner-board.test.ts.
 */

export type Unit = 'count' | 'pct' | 'money' | 'score'
export type Tone = 'good' | 'warn' | 'bad' | 'neutral'
export type TargetState = 'AHEAD' | 'ON_TRACK' | 'BEHIND' | 'NONE'

export interface Tile {
  key: string
  en: string; ar: string
  value: number | null
  unit: Unit
  /** the number it is compared with (last month, or the same part of last month) */
  prev: number | null
  /** % change for counts / money, points for percentages */
  change: number | null
  changeIsPoints: boolean
  higherIsBetter: boolean
  target: number | null
  targetState: TargetState
  tone: Tone
  /** a short line under the number */
  subEn?: string; subAr?: string
  /** the lines shown when the tile is opened */
  details?: { en: string; ar: string; value: string | number }[]
  href: string
}

/** The same part of last month: «we are on day 10 of 30» → a third of last month's count. */
export const paced = (prevFull: number | null, monthDone: number) => (prevFull == null ? null : Math.round(prevFull * Math.min(1, Math.max(0, monthDone)) * 100) / 100)

/** % change for counts / money; points for percentages. null when there is nothing to compare. */
export function changeOf(value: number | null, prev: number | null, unit: Unit): number | null {
  if (value == null || prev == null) return null
  if (unit === 'pct' || unit === 'score') return Math.round((value - prev) * 10) / 10
  if (prev === 0) return value === 0 ? 0 : null
  // early in the month the comparison is a fraction of one (0.7 of a student): a % would be noise
  if (Math.abs(prev) < 1) return null
  return Math.round(((value - prev) / Math.abs(prev)) * 1000) / 10
}

/**
 * The colour: a target decides first (behind = bad, on track / ahead = good); then a hard floor / ceiling of the metric
 * (badBelow / badAbove, warnBelow / warnAbove); then the direction of the change (10 % / 5 points worse = warn).
 */
export function toneOf(t: {
  value: number | null; change: number | null; unit: Unit; higherIsBetter: boolean; targetState: TargetState
  badBelow?: number; badAbove?: number; warnBelow?: number; warnAbove?: number
}): Tone {
  if (t.value == null) return 'neutral'
  if (t.targetState === 'BEHIND') return 'bad'
  if (t.badBelow != null && t.value < t.badBelow) return 'bad'
  if (t.badAbove != null && t.value > t.badAbove) return 'bad'
  if (t.targetState === 'AHEAD' || t.targetState === 'ON_TRACK') return 'good'
  if (t.warnBelow != null && t.value < t.warnBelow) return 'warn'
  if (t.warnAbove != null && t.value > t.warnAbove) return 'warn'
  if (t.change == null) return 'neutral'
  const worse = t.higherIsBetter ? -t.change : t.change
  const limit = t.unit === 'pct' || t.unit === 'score' ? 5 : 10
  if (worse >= limit) return 'warn'
  if (worse <= -limit / 2) return 'good'
  return 'neutral'
}

export function tile(t: Omit<Tile, 'change' | 'changeIsPoints' | 'tone' | 'targetState' | 'target'> & {
  target?: number | null; targetState?: TargetState; badBelow?: number; badAbove?: number; warnBelow?: number; warnAbove?: number
}): Tile {
  const change = changeOf(t.value, t.prev, t.unit)
  const targetState = t.targetState ?? 'NONE'
  const { badBelow, badAbove, warnBelow, warnAbove, ...rest } = t
  return {
    ...rest, target: t.target ?? null, change, changeIsPoints: t.unit === 'pct' || t.unit === 'score', targetState,
    tone: toneOf({ value: t.value, change, unit: t.unit, higherIsBetter: t.higherIsBetter, targetState, badBelow, badAbove, warnBelow, warnAbove }),
  }
}

/** Reasons for not continuing, most first (renewal answers). */
export function topReasons(rows: { reason: string | null }[], limit = 3) {
  const m = new Map<string, number>()
  for (const r of rows) m.set(r.reason ?? 'OTHER', (m.get(r.reason ?? 'OTHER') ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([reason, count]) => ({ reason, count }))
}

export const REASON_LABEL: Record<string, [string, string]> = {
  PRICE: ['Price', 'السعر'], TIME: ['Time', 'المعاد'], LEVEL: ['Level', 'المستوى'], TRAVEL: ['Travel', 'سفر'], OTHER: ['Other', 'سبب تاني'],
}

/** Bad tiles first, then the ones to watch, the rest in their order. */
export const TONE_RANK: Record<Tone, number> = { bad: 0, warn: 1, neutral: 2, good: 2 }
export function boardSummary(tiles: Tile[]) {
  return { bad: tiles.filter((t) => t.tone === 'bad').length, warn: tiles.filter((t) => t.tone === 'warn').length, good: tiles.filter((t) => t.tone === 'good').length }
}

/** The share of a month gone (Cairo date «YYYY-MM-DD»). */
export function monthDone(today: string) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), d = Number(today.slice(8, 10))
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d / days
}
