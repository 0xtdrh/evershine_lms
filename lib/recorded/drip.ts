/**
 * S73 (owner 29/11 «ضيف options أكتر»): lessons of a recorded course open little by little for each student.
 * Pure (tests/recorded-drip.test.ts). The course's `drip` setting:
 *   mode: NONE | EVERY_DAYS (every N days) | WEEKDAYS (on these weekdays) | PER_WEEK (N lessons a week) | DATES (fixed dates)
 *   firstOpen: lessons open at once at the start (default 1) · releaseHour: the hour (Cairo) a new lesson opens
 *   skipFridays / skipHolidays: no lesson opens on those days (it moves to the next day)
 *   cohortStart: everyone starts on this date (a «cohort») instead of their own start
 *   aheadIfDone: a student who finished the previous lesson may open the next one at once
 *   closeAfterDays: a lesson closes N days after it opened · notify: tell the family when a lesson opens
 */
import { isRealDay } from '@/lib/validation/day'
import { cairoMidnight } from '../dates/cairo'

export type DripMode = 'NONE' | 'EVERY_DAYS' | 'WEEKDAYS' | 'PER_WEEK' | 'DATES'
export interface DripConfig {
  mode: DripMode
  everyDays?: number | null
  weekdays?: number[] | null
  perWeek?: number | null
  dates?: string[] | null
  firstOpen?: number | null
  releaseHour?: number | null
  skipFridays?: boolean
  skipHolidays?: boolean
  cohortStart?: string | null
  aheadIfDone?: boolean
  closeAfterDays?: number | null
  notify?: boolean
}

const DAY = 86_400_000
const isDay = (s: unknown): s is string => typeof s === 'string' && isRealDay(s)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay()
const clampInt = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null)

/** Clean a stored / posted setting; null = no drip. */
export function parseDrip(v: unknown): DripConfig | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const mode = (['EVERY_DAYS', 'WEEKDAYS', 'PER_WEEK', 'DATES'] as const).find((m) => m === o.mode)
  if (!mode) return null
  const c: DripConfig = {
    mode,
    everyDays: mode === 'EVERY_DAYS' ? clampInt(o.everyDays, 1, 60) ?? 2 : null,
    weekdays: mode === 'WEEKDAYS' ? [...new Set((Array.isArray(o.weekdays) ? o.weekdays : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : null,
    perWeek: mode === 'PER_WEEK' ? clampInt(o.perWeek, 1, 7) ?? 2 : null,
    dates: mode === 'DATES' ? [...new Set((Array.isArray(o.dates) ? o.dates : []).filter(isDay))].sort().slice(0, 500) : null,
    firstOpen: clampInt(o.firstOpen, 0, 500) ?? 1,
    releaseHour: clampInt(o.releaseHour, 0, 23) ?? 0,
    skipFridays: o.skipFridays === true,
    skipHolidays: o.skipHolidays === true,
    cohortStart: isDay(o.cohortStart) ? o.cohortStart : null,
    aheadIfDone: o.aheadIfDone === true,
    closeAfterDays: clampInt(o.closeAfterDays, 1, 3650),
    notify: o.notify !== false,
  }
  if (c.mode === 'WEEKDAYS' && !c.weekdays!.length) return null
  if (c.mode === 'DATES' && !c.dates!.length) return null
  return c
}

/**
 * The day each lesson opens (index 0 = the first lesson), from the start day. Lessons past the DATES list never open
 * by date (null). Holidays: a set of 'YYYY-MM-DD'.
 */
export function dripDays(c: DripConfig, startDay: string, total: number, holidays: Set<string> = new Set()): (string | null)[] {
  const out: (string | null)[] = []
  const first = Math.min(total, c.firstOpen ?? 1)
  for (let i = 0; i < first; i++) out.push(startDay)
  if (c.mode === 'DATES') {
    const list = (c.dates ?? []).filter((d) => d >= startDay)
    for (let i = first; i < total; i++) out.push(list[i - first] ?? null)
    return out
  }
  const skip = (d: string) => (c.skipFridays && weekday(d) === 5) || (c.skipHolidays && holidays.has(d))
  let carry = 0 // releases that fell on a skipped day move to the next open day
  for (let d = 1; out.length < total && d < 3650; d++) {
    const day = addDays(startDay, d)
    let due = 0
    if (c.mode === 'EVERY_DAYS') due = d % (c.everyDays ?? 1) === 0 ? 1 : 0
    else if (c.mode === 'WEEKDAYS') due = c.weekdays!.includes(weekday(day)) ? 1 : 0
    else if (c.mode === 'PER_WEEK') due = Math.floor((d * (c.perWeek ?? 1)) / 7) - Math.floor(((d - 1) * (c.perWeek ?? 1)) / 7)
    carry += due
    if (carry > 0 && !skip(day)) { out.push(day); carry-- }
  }
  while (out.length < total) out.push(null)
  return out
}

/** When a day opens at the release hour (Cairo time, summer time included). */
export function openMoment(day: string, releaseHour = 0): number {
  return cairoMidnight(day).getTime() + releaseHour * 3_600_000
}

export interface DripState { open: boolean; opensOn: string | null; closed: boolean }

/** The state of each lesson for one student now. `done[i]` = lesson i finished (for «ahead if done»). */
export function dripStates(c: DripConfig, startDay: string, total: number, now: Date, done: boolean[] = [], holidays: Set<string> = new Set()): DripState[] {
  const start = c.cohortStart ?? startDay
  const days = dripDays(c, start, total, holidays)
  const t = now.getTime()
  return days.map((d, i) => {
    const byTime = !!d && t >= openMoment(d, c.releaseHour ?? 0)
    const ahead = !!c.aheadIfDone && i > 0 && !!done[i - 1]
    const open = byTime || ahead
    const closed = open && byTime && !!c.closeAfterDays && !!d && t > openMoment(d, c.releaseHour ?? 0) + c.closeAfterDays * DAY && !done[i]
    return { open: open && !closed, opensOn: d, closed }
  })
}

/** Lessons that open today (for the «a new lesson opened» message). */
export function opensToday(c: DripConfig, startDay: string, total: number, today: string, holidays: Set<string> = new Set()): number[] {
  return dripDays(c, c.cohortStart ?? startDay, total, holidays).flatMap((d, i) => (d === today && i >= (c.firstOpen ?? 1) ? [i] : []))
}
