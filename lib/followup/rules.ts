/**
 * Item 10 (owner 3/12) — pure rules. Tests: tests/learning-followup.test.ts.
 *  S82  a student with lessons who stopped opening the platform: day 3 the student, day 7 the parent, day 10 a task for the
 *       secretary, day 21 the branch manager (the days are a setting). A newer activity starts again from the beginning.
 *  S81  where students stop: per lesson (opened → finished), per part of the lesson, per minute of a video.
 */

export interface FollowUpSettings { on: boolean; days: [number, number, number, number] }
export const DEFAULT_FOLLOWUP: FollowUpSettings = { on: true, days: [3, 7, 10, 21] }

/** Owner's days, kept in order (each 1–120 and after the one before). */
export function cleanFollowUpSettings(raw: unknown): FollowUpSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = Array.isArray(r.days) ? r.days : []
  const days = DEFAULT_FOLLOWUP.days.map((def, i) => {
    const n = Math.round(Number(d[i]))
    return Number.isFinite(n) && n >= 1 && n <= 120 ? n : def
  }) as FollowUpSettings['days']
  for (let i = 1; i < 4; i++) if (days[i] <= days[i - 1]) days[i] = Math.min(120, days[i - 1] + 1)
  return { on: r.on === undefined ? DEFAULT_FOLLOWUP.on : r.on !== false, days }
}

export const DAY_MS = 86_400_000
export const daysSince = (last: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - last.getTime()) / DAY_MS))

/** The step that is due after N quiet days (0 = nothing yet, 4 = the branch manager). */
export function dueStage(days: number, s: FollowUpSettings): number {
  let st = 0
  s.days.forEach((d, i) => { if (days >= d) st = i + 1 })
  return st
}

/**
 * What to do now. `known` = the row we have (null = first time we look at this student).
 * - a newer activity than the row's → start again (stage 0, nothing sent)
 * - first time → only remember the stage (no flood of messages on the first run / for old quiet students)
 * - else → send each step between the stage done and the stage due, once
 */
export function decide(known: { lastActiveAt: Date; stage: number } | null, lastActiveAt: Date, due: number): { stage: number; send: number[]; reset: boolean } {
  if (!known) return { stage: due, send: [], reset: false }
  if (lastActiveAt.getTime() > known.lastActiveAt.getTime()) return { stage: due, send: due ? [due] : [], reset: true }
  if (due <= known.stage) return { stage: known.stage, send: [], reset: false }
  const send: number[] = []
  for (let s = known.stage + 1; s <= due; s++) send.push(s)
  return { stage: due, send, reset: false }
}

// ── S81 exit points ──

export interface FunnelRow { id: string; number: number; title: string; opened: number; done: number; pctOfStart: number | null; dropFromPrev: number | null }

/** Per lesson: students who opened it and finished it; % of the students who opened the first lesson; drop from the lesson before. */
export function lessonFunnel(sessions: { id: string; number: number; title: string }[], opened: Map<string, Set<string>>, done: Map<string, Set<string>>): FunnelRow[] {
  const sorted = [...sessions].sort((a, b) => a.number - b.number)
  const start = sorted.length ? opened.get(sorted[0].id)?.size ?? 0 : 0
  let prev: number | null = null
  return sorted.map((s) => {
    const o = opened.get(s.id)?.size ?? 0
    const row: FunnelRow = { ...s, opened: o, done: done.get(s.id)?.size ?? 0, pctOfStart: start ? Math.round((o / start) * 100) : null, dropFromPrev: prev ? Math.round(((prev - o) / prev) * 100) : null }
    prev = o
    return row
  })
}

export interface BlockStop { id: string; order: number; type: string; title: string; reached: number; done: number; stopPct: number | null; flag: boolean }
export const STOP_FLAG_PCT = 40
export const STOP_MIN_STUDENTS = 5

/**
 * Inside one lesson: for each part, how many reached it (finished the part before, or it is the first) and how many finished it.
 * stopPct = of those who reached it, how many did not finish it. flag = ≥ 40% stopped there with at least 5 students.
 */
export function blockStops(blocks: { id: string; order: number; type: string; title: string }[], openedLesson: number, done: Map<string, Set<string>>): BlockStop[] {
  const sorted = [...blocks].sort((a, b) => a.order - b.order)
  let reached = openedLesson
  return sorted.map((b) => {
    const d = done.get(b.id)?.size ?? 0
    const stopPct = reached > 0 ? Math.max(0, Math.round(((reached - d) / reached) * 100)) : null
    const row: BlockStop = { ...b, reached, done: d, stopPct, flag: stopPct !== null && stopPct >= STOP_FLAG_PCT && reached >= STOP_MIN_STUDENTS }
    reached = d
    return row
  })
}

/**
 * One video: for each minute, how many students watched some of that minute (retention), and where the ones who did not
 * finish stopped (their last position). ranges = merged watched parts [[start, end], …] in seconds.
 */
export function videoRetention(watches: { durationSec: number; ranges: unknown; lastPosition: number; completed: boolean }[]): { minutes: number; watched: number[]; stopped: number[]; students: number; finished: number } {
  const dur = Math.max(0, ...watches.map((w) => w.durationSec || 0))
  const minutes = Math.max(1, Math.ceil(dur / 60))
  const watched = new Array(minutes).fill(0)
  const stopped = new Array(minutes).fill(0)
  for (const w of watches) {
    const seen = new Set<number>()
    for (const r of Array.isArray(w.ranges) ? w.ranges : []) {
      if (!Array.isArray(r) || r.length < 2) continue
      const a = Math.max(0, Number(r[0]) || 0), b = Math.max(a, Number(r[1]) || 0)
      for (let m = Math.floor(a / 60); m <= Math.min(minutes - 1, Math.floor(Math.max(a, b - 1) / 60)); m++) seen.add(m)
    }
    seen.forEach((m) => { watched[m]++ })
    if (!w.completed) stopped[Math.min(minutes - 1, Math.max(0, Math.floor((w.lastPosition || 0) / 60)))]++
  }
  return { minutes, watched, stopped, students: watches.length, finished: watches.filter((w) => w.completed).length }
}
