/**
 * S63 (12/12): a session day for people to read — «الاتنين 14 ديسمبر» / «Mon 14 Dec» — instead of the raw «2026-12-14».
 * Input is a plain YYYY-MM-DD day (Cairo); noon UTC keeps it on the same calendar day in Cairo. Latin digits (owner rule).
 */
export function sessionDay(date: string, ar: boolean): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date
  const d = new Date(`${date}T12:00:00Z`)
  return d.toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: ar ? 'long' : 'short', day: 'numeric', month: ar ? 'long' : 'short', timeZone: 'Africa/Cairo' })
}
