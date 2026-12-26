/**
 * S637 «your child's week» (owner 9/12: every FRIDAY at 10:00 Cairo, docs/design-parent-portal-top4.md) — pure parts:
 * the week (Saturday → Friday), whether it is time to send, and the short message. Tested in tests/week-digest.test.ts.
 */

const DAY = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const at = (day: string) => new Date(`${day}T00:00:00Z`)

/** The week that ends on `friday` (YYYY-MM-DD): Saturday … Friday. */
export function weekOf(friday: string): { from: string; to: string } {
  return { from: ymd(new Date(at(friday).getTime() - 6 * DAY)), to: friday }
}

/**
 * The Friday whose digest is due now, or null. Due from Friday 10:00 Cairo; Saturday still sends it (nobody opened the
 * system on Friday → the poll did not run). `today` = Cairo date, `hour` = Cairo hour.
 */
export function dueFriday(today: string, hour: number): string | null {
  const wd = at(today).getUTCDay() // 5 = Friday, 6 = Saturday
  if (wd === 5) return hour >= 10 ? today : null
  if (wd === 6) return ymd(new Date(at(today).getTime() - DAY))
  return null
}

/** The latest Friday on or before `today` (the page opens that week by default). */
export function lastFriday(today: string): string {
  const wd = at(today).getUTCDay()
  return ymd(new Date(at(today).getTime() - ((wd + 2) % 7) * DAY))
}

export interface ChildWeekLite { mark?: number | null; nova?: { points: number; badges: string[] } | null; gym?: { days: number; pct: number } | null; firstName: string; attended: number; sessions: number; homeworkDone: number; homeworkOpen: number; learning: boolean }

/** One short Arabic line per child (the notification text); English for the English screen. */
export function weekLine(c: ChildWeekLite): { en: string; ar: string } {
  if (!c.learning) return { en: `${c.firstName}: see the week in the portal.`, ar: `${c.firstName}: شوف أسبوعه في البوابة.` }
  const en: string[] = [`attended ${c.attended}/${c.sessions}`]
  const ar: string[] = [`حضر ${c.attended} من ${c.sessions}`]
  if (c.homeworkDone) { en.push(`${c.homeworkDone} homework sent`); ar.push(`سلّم ${c.homeworkDone} واجب`) }
  if (c.mark != null) { en.push(`homework mark ${c.mark}%`); ar.push(`درجة الواجب ${c.mark}%`) }
  if (c.homeworkOpen) { en.push(`${c.homeworkOpen} homework left`); ar.push(`فاضل ${c.homeworkOpen} واجب`) }
  return { en: `${c.firstName}: ${en.join(', ')}.`, ar: `${c.firstName}: ${ar.join('، ')}.` }
}

/** Send to this family? Only when at least one child had sessions that week (owner: no empty messages). */
export const worthSending = (kids: Pick<ChildWeekLite, 'sessions'>[]) => kids.some((k) => k.sessions > 0)
