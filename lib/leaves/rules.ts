/** Staff leaves — pure date maths (S2674). Tests: tests/leaves-rules.test.ts. */

const DAY_MS = 86_400_000

/** The days of a leave that are not over yet (YYYY-MM-DD, first to last). */
export function leaveDaysFrom(start: Date, end: Date, today: string): string[] {
  const last = end.toISOString().slice(0, 10)
  const first = start.toISOString().slice(0, 10)
  const out: string[] = []
  for (let d = first > today ? first : today; d <= last; d = new Date(Date.parse(`${d}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10)) out.push(d)
  return out
}

/** The absence row of one leave day. The id says which leave it came from, so a second run never makes it twice. */
export const leaveAbsenceId = (leaveId: string, day: string) => `lv-${leaveId}-${day}`

/** First and last moment of the calendar month a leave starts in (UTC, like the stored dates). */
export function monthOfLeave(start: Date): { from: Date; before: Date } {
  return { from: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)), before: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)) }
}
