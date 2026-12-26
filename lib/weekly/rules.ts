/**
 * Stage 3-C of the January plan — the week in one place (pure rules).
 *  S2734  three questions a week between a person and his manager; what he promises becomes his tasks
 *  S2773  the weekly meeting in 10 minutes: the sheet is made an hour before (last decisions, 3 numbers that moved,
 *         children at risk, what is stuck, the new decisions)
 *  Friday board: the owner's week against the week before
 * A week runs Saturday … Friday and is named by its Friday (like «your child's week»). Tests: tests/weekly.test.ts.
 */
import { z } from 'zod'

const DAY = 86_400_000
const at = (d: string) => new Date(`${d}T12:00:00Z`)
const ymd = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (d: string, n: number) => ymd(new Date(at(d).getTime() + n * DAY))
export const weekday = (d: string) => at(d).getUTCDay()

/** The Friday that closes the week `today` is in. */
export const weekKey = (today: string) => addDays(today, (5 - weekday(today) + 7) % 7)
/** Saturday … Friday of the week named `friday`. */
export const weekDays = (friday: string) => ({ from: addDays(friday, -6), to: friday })

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const weeklySchema = z.object({
  checkinOn: z.boolean().default(true),
  checkinDay: z.number().int().min(0).max(6).default(4),
  branchOn: z.boolean().default(false),
  branchDay: z.number().int().min(0).max(6).default(6),
  branchTime: time.default('12:00'),
  instructorsOn: z.boolean().default(false),
  instructorsDay: z.number().int().min(0).max(6).default(5),
  instructorsTime: time.default('18:00'),
  /** 1 = every week, 2 = every two weeks (owner 25/12) */
  instructorsEvery: z.number().int().min(1).max(4).default(2),
  instructorsLeadId: z.string().max(40).nullable().default(null),
  fridayOn: z.boolean().default(true),
})
export type WeeklySettings = z.infer<typeof weeklySchema>
export const DEFAULT_WEEKLY: WeeklySettings = weeklySchema.parse({})

/** S2734: the reminder day until the week closes. */
export const checkinDue = (s: WeeklySettings, today: string) => {
  if (!s.checkinOn) return false
  const order = (d: number) => (d + 1) % 7 // Saturday first
  return order(weekday(today)) >= order(s.checkinDay)
}

export type MeetingKind = 'BRANCH' | 'INSTRUCTORS'
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
/** The hour before a meeting until three hours after it started. */
export const nearMeeting = (at_: string, now: string) => { const t = mins(at_), n = mins(now); return n >= t - 60 && n <= t + 180 }
/** S2791 (owner 26/12 «الاجتماع متغير»): the date of the next meeting is written each time; today is fine while its hour did not pass. */
export const planProblem = (date: string, t: string, today: string, now: string) => (date < today || (date === today && mins(t) <= mins(now)) ? 'PAST' : date > addDays(today, 90) ? 'FAR' : null)
/** The sheet is made in the hour before the meeting, and still during the three hours after it (a slow start, a closed laptop). */
export function sheetDue(s: WeeklySettings, kind: MeetingKind, today: string, now: string, lastDate: string | null): boolean {
  const on = kind === 'BRANCH' ? s.branchOn : s.instructorsOn
  const day = kind === 'BRANCH' ? s.branchDay : s.instructorsDay
  if (!on || weekday(today) !== day || !nearMeeting(kind === 'BRANCH' ? s.branchTime : s.instructorsTime, now)) return false
  if (kind === 'BRANCH' || s.instructorsEvery === 1 || !lastDate) return true
  // «every two weeks» counts from the last one that was really made; three days of slack for a moved day
  return (at(today).getTime() - at(lastDate).getTime()) / DAY >= s.instructorsEvery * 7 - 3
}
/** One sheet per branch and day: the id itself stops a second one made at the same moment. */
export const sheetId = (kind: MeetingKind, campusId: string | null, date: string) => (kind === 'BRANCH' ? `wmb-${campusId}-${date}` : `wmi-${date}`)

export interface Metric { key: string; en: string; ar: string; now: number | null; prev: number | null; higherIsBetter: boolean; unit: 'count' | 'pct' | 'score' | 'money' }
export interface Change extends Metric { diff: number; good: boolean }
/** «3 numbers that moved»: the biggest move against its own size; a worse one goes before a better one of the same size. */
export function topChanges(rows: Metric[], n = 3): Change[] {
  return rows.filter((r) => r.now !== null && r.prev !== null && r.now !== r.prev)
    .map((r) => {
      const diff = Math.round((r.now! - r.prev!) * 10) / 10
      const base = r.unit === 'pct' ? 100 : r.unit === 'score' ? 5 : Math.max(Math.abs(r.prev!), Math.abs(r.now!), 4)
      return { ...r, diff, good: diff > 0 === r.higherIsBetter, size: Math.abs(diff) / base }
    })
    .sort((a, b) => b.size - a.size || Number(a.good) - Number(b.good))
    .slice(0, n)
    .map(({ size: _size, ...r }) => r)
}
export const withDiff = (r: Metric) => ({ ...r, diff: r.now === null || r.prev === null ? null : Math.round((r.now - r.prev) * 10) / 10 })

/** Money never goes into a meeting sheet the whole team reads: a family is there for what the team can do about it. */
export const teamReasons = (reasons: { en: string; ar: string; money?: boolean }[]) => reasons.filter((r) => !r.money).map(({ en, ar }) => ({ en, ar }))

export interface Promise_ { text: string; taskId: string | null }
/** Saving again in the same week keeps the promises already made (their tasks live on) and adds only the new ones. */
export function newPromises(old: Promise_[], sent: string[], max = 5): string[] {
  const norm = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase()
  const have = new Set(old.map((p) => norm(p.text)))
  const out: string[] = []
  for (const t of sent.map((x) => x.trim().slice(0, 200)).filter((x) => x.length >= 2)) {
    if (have.has(norm(t)) || old.length + out.length >= max) continue
    have.add(norm(t)); out.push(t)
  }
  return out
}
