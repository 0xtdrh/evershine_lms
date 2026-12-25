/**
 * 1-ج temporary times for a period (Ramadan) — pure rules, no database (docs/design-ramadan-schedule.md).
 * - `weeklySlotsOn`: which weekly times a group has on a date (period times inside a period, else its normal times).
 * - `moveTimes`: «move them all» — +N hours and / or one fixed time, only for sessions inside a time range (owner: both).
 * - `noticeStep`: which family message is due today (N days before, the day before, «back to normal» after the end).
 */
import { isRealDay } from '@/lib/validation/day'
import { z } from 'zod'
import { hasAnyTimes, weeklySlotsOn, type PeriodTimes, type Slot } from '@/lib/groups/schedule-calendar'

export { hasAnyTimes, weeklySlotsOn, type PeriodTimes }

const DAY_MS = 86_400_000
const parse = (s: string) => new Date(`${s}T00:00:00.000Z`)
export const addDays = (s: string, n: number) => new Date(parse(s).getTime() + n * DAY_MS).toISOString().slice(0, 10)
export const DATE = { test: isRealDay }
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export const periodSchema = z.object({
  name: z.string().trim().min(2).max(80),
  fromDate: z.string().regex(DATE),
  toDate: z.string().regex(DATE),
  campusId: z.preprocess((v) => (v === '' ? null : v), z.string().min(1).max(40).nullable().optional()),
  noticeDays: z.number().int().min(1).max(30).optional(),
}).refine((p) => p.toDate >= p.fromDate, { message: 'The end must be on or after the start', path: ['toDate'] })
  .refine((p) => (parse(p.toDate).getTime() - parse(p.fromDate).getTime()) / DAY_MS <= 92, { message: 'A period is 3 months at most', path: ['toDate'] })

const slotSchema = z.object({ dayOfWeek: z.number().int().min(0).max(6), time: z.string().regex(TIME), mode: z.enum(['BRANCH', 'ONLINE', 'RECORDED']).optional(), roomId: z.string().min(1).max(40).optional() })
export const groupTimesSchema = z.object({
  rows: z.array(z.object({ classSectionId: z.string().min(1).max(40), off: z.boolean().default(false), slots: z.array(slotSchema).max(14).default([]) })).min(1).max(500),
})

export type PeriodInput = z.infer<typeof periodSchema>
export type GroupTimesInput = z.infer<typeof groupTimesSchema>['rows']

export const moveSchema = z.object({
  /** only sessions at or after / before these times (empty = all) */
  fromTime: z.string().regex(TIME).optional(),
  untilTime: z.string().regex(TIME).optional(),
  /** add hours (may be negative), or put them all at one time */
  shiftHours: z.number().min(-12).max(12).optional(),
  setTime: z.string().regex(TIME).optional(),
}).refine((m) => m.shiftHours !== undefined || !!m.setTime, { message: 'Choose hours to add or a time', path: ['shiftHours'] })
export type MoveRule = z.infer<typeof moveSchema>

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/**
 * «Move them all»: each slot inside [fromTime, untilTime) gets +shiftHours or the fixed setTime. A move that would leave
 * the day (before 00:00 / after 23:59) keeps the old time and is reported, so nothing jumps to another day silently.
 */
export function moveTimes(slots: Slot[], rule: MoveRule): { slots: Slot[]; moved: number; skipped: number } {
  let moved = 0, skipped = 0
  const out = slots.map((s) => {
    const m = toMin(s.time)
    if (rule.fromTime && m < toMin(rule.fromTime)) return s
    if (rule.untilTime && m >= toMin(rule.untilTime)) return s
    const next = rule.setTime ? toMin(rule.setTime) : m + Math.round((rule.shiftHours ?? 0) * 60)
    if (next < 0 || next > 23 * 60 + 59) { skipped++; return s }
    moved++
    return { ...s, time: toTime(next) }
  })
  return { slots: out.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.time.localeCompare(b.time)), moved, skipped }
}

/** The end of a session that starts at `time` and lasts `minutes` (shown next to each time; past midnight wraps). */
export const endTime = (time: string, minutes: number) => toTime((toMin(time) + Math.max(0, Math.round(minutes))) % (24 * 60))

/** Same instructor, same weekday + time, inside the period → a clash (shown before saving). */
export function timeClashes(rows: { groupId: string; teacherId: string | null; slots: Slot[] }[]): { teacherId: string; dayOfWeek: number; time: string; groupIds: string[] }[] {
  const seen = new Map<string, string[]>()
  for (const r of rows) {
    if (!r.teacherId) continue
    for (const s of r.slots) {
      const k = `${r.teacherId}|${s.dayOfWeek}|${s.time}`
      seen.set(k, [...new Set([...(seen.get(k) ?? []), r.groupId])])
    }
  }
  return [...seen].filter(([, ids]) => ids.length > 1).map(([k, groupIds]) => {
    const [teacherId, dow, time] = k.split('|')
    return { teacherId, dayOfWeek: Number(dow), time, groupIds }
  })
}

export type NoticeStep = 'BEFORE' | 'DAY_BEFORE' | 'END'
/**
 * Which family message is due on `today`. BEFORE from `noticeDays` before the start (sent once, also if the period was made
 * later than that); DAY_BEFORE on the day before; END on the day after the period. Missed days catch up (the job may skip one).
 */
export function noticeStep(p: { fromDate: string; toDate: string; noticeDays: number; noticeSentAt: Date | null; dayBeforeSentAt: Date | null; endSentAt: Date | null }, today: string): NoticeStep | null {
  if (today > p.toDate) return p.endSentAt || today > addDays(p.toDate, 7) ? null : 'END'
  if (today >= p.fromDate) return null
  if (today === addDays(p.fromDate, -1)) return p.dayBeforeSentAt ? null : 'DAY_BEFORE'
  if (today >= addDays(p.fromDate, -p.noticeDays)) return p.noticeSentAt ? null : 'BEFORE'
  return null
}

/** Groups still waiting for period times (shown on the page and in «your work today» within a week of the start). */
export const missingTimes = (groupIds: string[], decided: Set<string>) => groupIds.filter((id) => !decided.has(id))
