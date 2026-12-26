/**
 * Dates in Egypt time (Africa/Cairo). The server runs in UTC, so "today" for a
 * birthday or a morning summary must be computed in Cairo (owner, 2026-10-03).
 * Pure functions: tests in tests/phase-c.test.ts.
 */

export interface Ymd { y: number; m: number; d: number }

/** Calendar date in Cairo for an instant. */
export function cairoYmd(at: Date = new Date()): Ymd {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return { y: get('year'), m: get('month'), d: get('day') }
}

export const ymdKey = (v: Ymd) => `${v.y}-${String(v.m).padStart(2, '0')}-${String(v.d).padStart(2, '0')}`
export const cairoToday = (at: Date = new Date()) => ymdKey(cairoYmd(at))

/**
 * SUMMER TIME (owner 6/12): Egypt brought summer time back in 2023 (last Friday of April → last Thursday of October,
 * UTC+3; otherwise UTC+2). Never write «+02:00» or «2 * 3_600_000» for Cairo — use these.
 */
const HOUR = 3_600_000
let offsetFmt: Intl.DateTimeFormat | null = null
/** Hours Cairo is ahead of UTC at an instant (2 in winter, 3 in summer time). */
export function cairoOffsetHours(at: Date | number = new Date()): number {
  offsetFmt ??= new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', timeZoneName: 'shortOffset' })
  const v = offsetFmt.formatToParts(new Date(at)).find((p) => p.type === 'timeZoneName')?.value ?? ''
  const m = v.match(/GMT([+-]\d+)(?::(\d+))?/)
  return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0) : 2
}

/** The UTC instant a Cairo day («YYYY-MM-DD») starts (on the spring switch day midnight does not exist: 01:00 then). */
export function cairoMidnight(day: string): Date {
  const utc = Date.parse(`${day}T00:00:00Z`)
  for (const h of [3, 2]) {
    const t = utc - h * HOUR
    if (cairoToday(new Date(t)) === day) return new Date(t)
  }
  return new Date(utc - 2 * HOUR)
}

/** The UTC instant a Cairo month («YYYY-MM») starts. */
export const cairoMonthStart = (ym: string) => cairoMidnight(`${ym}-01`)

/** The next Cairo day start after `day` (= the end of `day`). */
export function cairoNextMidnight(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return cairoMidnight(ymdKey(addDays({ y, m, d }, 1)))
}

/** Summer-time periods [from, to) as UTC instants, years from..to (worked out from the time-zone data, not hard-coded). */
export function cairoSummerPeriods(fromYear = 2023, toYear = new Date().getUTCFullYear() + 5): Array<[Date, Date]> {
  const out: Array<[Date, Date]> = []
  const flip = (a: number, b: number) => { // first instant in (a, b] with a different offset than a
    const oa = cairoOffsetHours(a)
    while (b - a > 60_000) { const mid = Math.floor((a + b) / 2); if (cairoOffsetHours(mid) === oa) a = mid; else b = mid }
    return Math.floor(b / 60_000) * 60_000 // switches happen on a whole minute
  }
  for (let y = fromYear; y <= toYear; y++) {
    const jan = Date.UTC(y, 0, 15), jul = Date.UTC(y, 6, 15), dec = Date.UTC(y, 11, 15)
    if (cairoOffsetHours(jul) <= cairoOffsetHours(jan)) continue // no summer time that year
    out.push([new Date(flip(jan, jul)), new Date(flip(jul, dec))])
  }
  return out
}

export function isLeapYear(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
}

/**
 * Month/day of the birthday in a given year. A 29 February birthday is
 * celebrated on 28 February in non-leap years.
 * Birth dates are stored as @db.Date (midnight UTC), so read them in UTC.
 */
export function birthdayInYear(dob: Date, year: number): { m: number; d: number } {
  const m = dob.getUTCMonth() + 1
  const d = dob.getUTCDate()
  if (m === 2 && d === 29 && !isLeapYear(year)) return { m: 2, d: 28 }
  return { m, d }
}

export function isBirthdayOn(dob: Date | null | undefined, day: Ymd): boolean {
  if (!dob || isNaN(dob.getTime())) return false
  const b = birthdayInYear(dob, day.y)
  return b.m === day.m && b.d === day.d
}

/** Age the person turns on their birthday in `year`. */
export function ageInYear(dob: Date, year: number) {
  return year - dob.getUTCFullYear()
}

/** Age today (completed years) in Cairo. */
export function ageOn(dob: Date, day: Ymd): number {
  const b = birthdayInYear(dob, day.y)
  const had = day.m > b.m || (day.m === b.m && day.d >= b.d)
  return day.y - dob.getUTCFullYear() - (had ? 0 : 1)
}

/** Adds days to a Y-M-D (calendar maths in UTC, no time-zone drift). */
export function addDays(day: Ymd, n: number): Ymd {
  const t = new Date(Date.UTC(day.y, day.m - 1, day.d + n))
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }
}

/**
 * Next birthday on or after `from` within `days` days (0 = only today).
 * Returns how many days away it is, or null.
 */
export function daysUntilBirthday(dob: Date | null | undefined, from: Ymd, days: number): number | null {
  if (!dob || isNaN(dob.getTime())) return null
  for (let i = 0; i <= days; i++) if (isBirthdayOn(dob, addDays(from, i))) return i
  return null
}

/** The real moment of a Cairo wall-clock date + time ("2026-10-09", "16:30"), DST aware. */
export function cairoDateTimeToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = (time || '00:00').split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh || 0, mm || 0)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(guess)).map((p) => [p.type, p.value])
  )
  const shown = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute))
  return new Date(guess - (shown - guess))
}

/** S444 (9/12): a day for a message to a family — «الأربعاء 9 ديسمبر» (Latin digits, Cairo day). «YYYY-MM-DD» strings
 *  are read as that calendar day; a Date is read in Cairo time. Anything else comes back as it is. */
export function arDay(v: string | Date | null | undefined): string {
  if (!v) return ''
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return arDay(new Date(v)) // a full moment: its Cairo day
  const d = typeof v === 'string' ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : null) : v
  if (!d || Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: typeof v === 'string' ? 'UTC' : 'Africa/Cairo' })
}
