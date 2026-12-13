/**
 * S63 (12/12): a session day for people to read — «الاتنين 14 ديسمبر» / «Mon 14 Dec» — instead of the raw «2026-12-14».
 * Input is a plain YYYY-MM-DD day (Cairo); noon UTC keeps it on the same calendar day in Cairo. Latin digits (owner rule).
 */
export function sessionDay(date: string, ar: boolean): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date
  const d = new Date(`${date}T12:00:00Z`)
  return d.toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: ar ? 'long' : 'short', day: 'numeric', month: ar ? 'long' : 'short', timeZone: 'Africa/Cairo' })
}

/** «14 ديسمبر» / «14 Dec» for a stored YYYY-MM-DD day (lists, tasks). */
export function shortDay(date: string, ar: boolean): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}
