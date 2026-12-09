/**
 * S586 (owner 9/12): what is happening with the child RIGHT NOW, one line on the parent's home card.
 * Pure (tests/kid-now.test.ts). Order = what matters most to a parent at this minute:
 *   pickup waiting → picked up → attended / absent today → today's session cancelled / postponed → in the session now →
 *   session later today → an excuse already sent for the next session → homework due by tomorrow.
 * Never an instructor name (portal rule). Times are «HH:MM» Cairo.
 */

export type KidNow =
  | { kind: 'PICKUP_WAITING'; tone: 'warn'; since: string }
  | { kind: 'PICKED_UP'; tone: 'good'; at: string; by: string | null }
  | { kind: 'ATTENDED'; tone: 'good'; at: string | null; late: boolean }
  | { kind: 'ABSENT'; tone: 'bad'; excused: boolean }
  | { kind: 'CANCELLED'; tone: 'warn'; time: string }
  | { kind: 'POSTPONED'; tone: 'info'; time: string; to: { date: string; time: string } | null }
  | { kind: 'IN_SESSION'; tone: 'info'; time: string }
  | { kind: 'LATER_TODAY'; tone: 'info'; time: string }
  | { kind: 'EXCUSE_SENT'; tone: 'info'; date: string; time: string }
  | { kind: 'HOMEWORK_DUE'; tone: 'warn'; count: number; tomorrow: boolean }

export interface KidNowInput {
  /** Cairo clock «HH:MM» */
  clock: string
  /** today's sessions of the child (any status) */
  today: { time: string; status: string }[]
  /** the next SCHEDULED session after today (for «postponed to …») */
  next: { date: string; time: string } | null
  attendance: { status: string; at: string | null } | null
  pickup: { endedAt: string; handedAt: string | null; by: string | null } | null
  /** an excuse waiting / approved for the next session */
  excuseNext: { date: string; time: string } | null
  homeworkDueToday: number
  homeworkDueTomorrow: number
}

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
/** a session counts as «now» from its start for two hours (sessions here are 60–120 minutes). */
export const SESSION_WINDOW_MIN = 120

export function kidNow(k: KidNowInput): KidNow | null {
  if (k.pickup && !k.pickup.handedAt) return { kind: 'PICKUP_WAITING', tone: 'warn', since: k.pickup.endedAt }
  if (k.pickup?.handedAt) return { kind: 'PICKED_UP', tone: 'good', at: k.pickup.handedAt, by: k.pickup.by }
  if (k.attendance) {
    const s = k.attendance.status
    if (s === 'PRESENT' || s === 'LATE') return { kind: 'ATTENDED', tone: 'good', at: k.attendance.at, late: s === 'LATE' }
    if (s === 'ABSENT' || s === 'EXCUSED') return { kind: 'ABSENT', tone: 'bad', excused: s === 'EXCUSED' }
  }
  const now = mins(k.clock)
  const sorted = [...k.today].sort((a, b) => mins(a.time) - mins(b.time))
  const cancelled = sorted.find((s) => s.status === 'CANCELLED')
  const holiday = sorted.find((s) => s.status === 'HOLIDAY')
  const live = sorted.filter((s) => s.status !== 'CANCELLED' && s.status !== 'HOLIDAY')
  const running = live.find((s) => now >= mins(s.time) && now < mins(s.time) + SESSION_WINDOW_MIN)
  if (running) return { kind: 'IN_SESSION', tone: 'info', time: running.time }
  const later = live.find((s) => mins(s.time) > now)
  if (!later) {
    if (cancelled) return { kind: 'CANCELLED', tone: 'warn', time: cancelled.time }
    if (holiday) return { kind: 'POSTPONED', tone: 'info', time: holiday.time, to: k.next }
  }
  if (later) return { kind: 'LATER_TODAY', tone: 'info', time: later.time }
  if (k.excuseNext) return { kind: 'EXCUSE_SENT', tone: 'info', date: k.excuseNext.date, time: k.excuseNext.time }
  if (k.homeworkDueToday + k.homeworkDueTomorrow > 0)
    return { kind: 'HOMEWORK_DUE', tone: 'warn', count: k.homeworkDueToday + k.homeworkDueTomorrow, tomorrow: k.homeworkDueToday === 0 }
  return null
}

/** S588 (owner 9/12): the order of the children NEVER changes (oldest first, then by name); a child with
 *  something today or waiting gets a highlight instead of moving up. */
export function orderKidsFixed<K extends { age: number | null; firstName: string }>(kids: K[]): K[] {
  return kids.map((k, i) => ({ k, i }))
    .sort((a, b) => (b.k.age ?? -1) - (a.k.age ?? -1) || a.k.firstName.localeCompare(b.k.firstName) || a.i - b.i)
    .map((x) => x.k)
}

export function kidHighlight(k: { needs: number; now: KidNow | null }): boolean {
  if (k.needs > 0) return true
  return !!k.now && ['PICKUP_WAITING', 'IN_SESSION', 'LATER_TODAY', 'CANCELLED', 'POSTPONED'].includes(k.now.kind)
}
