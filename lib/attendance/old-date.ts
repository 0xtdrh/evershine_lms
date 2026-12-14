/**
 * S480 (8/12): attendance for a day more than OLD_ATTENDANCE_DAYS before today (Cairo) is a «late correction»: the screens
 * ask «are you sure?» first and the server writes who changed which student from what to what in the change log.
 * Pure (shared by the screens and the API).
 */
export const OLD_ATTENDANCE_DAYS = 14

export function daysBefore(day: string, today: string): number {
  const a = Date.parse(`${day}T00:00:00Z`), b = Date.parse(`${today}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.round((b - a) / 86_400_000)
}

export function isOldAttendanceDay(day: string, today: string): boolean {
  return daysBefore(day, today) > OLD_ATTENDANCE_DAYS
}

/** The change log keeps those changes as a list; its screen wants «name: before → after» (a list crashed the page, final test 14/12). */
export function namedChanges(changes: unknown, names: Map<string, string>): unknown {
  const c = changes as { changed?: unknown } | null
  if (!c || typeof c !== 'object' || !Array.isArray(c.changed)) return changes
  return {
    ...c,
    changed: Object.fromEntries((c.changed as { enrollmentId?: string; from?: unknown; to?: unknown }[]).map((x, i) => [names.get(x.enrollmentId ?? '') ?? x.enrollmentId ?? String(i + 1), [x.from ?? null, x.to ?? null]])),
  }
}

/** The enrollments named in one change-log row. */
export const changedEnrollments = (changes: unknown): string[] => {
  const list = (changes as { changed?: unknown } | null)?.changed
  return Array.isArray(list) ? list.map((x: { enrollmentId?: string }) => x?.enrollmentId).filter((x): x is string => !!x) : []
}

/** before → after for the students whose status really changed (new rows have before = null) */
export function attendanceChanges(before: Map<string, string>, after: { studentEnrollmentId: string; status: string }[]) {
  return after
    .filter((r) => before.get(r.studentEnrollmentId) !== r.status)
    .map((r) => ({ enrollmentId: r.studentEnrollmentId, from: before.get(r.studentEnrollmentId) ?? null, to: r.status }))
}
