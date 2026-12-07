/**
 * S446 (pre-launch): «launch week» — the owner watches the last 24 hours hour by hour: new bookings, payments (count + money),
 * complaints opened, errors, slow screens. Pure maths only (tests/launch-watch.test.ts); the engine reads the rows.
 * Hours are Cairo hours (Africa/Cairo, summer time included).
 */

export type LaunchEvent = { at: Date; amount?: number }
export type LaunchKind = 'bookings' | 'payments' | 'complaints' | 'errors'
export type HourRow = { hour: string; bookings: number; payments: number; money: number; complaints: number; errors: number }

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' })
/** «HH» of a moment in Cairo. */
export const cairoHour = (d: Date) => hourFmt.format(d).padStart(2, '0')

/** The last `hours` whole hours ending with the current one, oldest first, as Cairo «HH» labels with their start time. */
export function hourSlots(now: Date, hours = 24): { hour: string; from: Date; to: Date }[] {
  const end = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000) // Cairo is a whole-hour offset from UTC
  const out: { hour: string; from: Date; to: Date }[] = []
  for (let i = hours; i >= 1; i--) {
    const from = new Date(end.getTime() - i * 3_600_000)
    out.push({ hour: cairoHour(from), from, to: new Date(from.getTime() + 3_600_000) })
  }
  return out
}

/** Puts each event in its hour; events outside the window are left out. */
export function bucketByHour(now: Date, events: Record<LaunchKind, LaunchEvent[]>, hours = 24): HourRow[] {
  const slots = hourSlots(now, hours)
  const rows: HourRow[] = slots.map((s) => ({ hour: s.hour, bookings: 0, payments: 0, money: 0, complaints: 0, errors: 0 }))
  const start = slots[0].from.getTime()
  const idx = (d: Date) => { const i = Math.floor((d.getTime() - start) / 3_600_000); return i >= 0 && i < rows.length ? i : -1 }
  for (const kind of ['bookings', 'payments', 'complaints', 'errors'] as const) {
    for (const e of events[kind]) {
      const i = idx(e.at)
      if (i < 0) continue
      rows[i][kind] += 1
      if (kind === 'payments') rows[i].money += Math.round((e.amount ?? 0) * 100) / 100
    }
  }
  return rows
}

export type LaunchTotals = { bookings: number; payments: number; money: number; complaints: number; errors: number }
export const totalsOf = (rows: HourRow[]): LaunchTotals => rows.reduce(
  (t, r) => ({ bookings: t.bookings + r.bookings, payments: t.payments + r.payments, money: Math.round((t.money + r.money) * 100) / 100, complaints: t.complaints + r.complaints, errors: t.errors + r.errors }),
  { bookings: 0, payments: 0, money: 0, complaints: 0, errors: 0 },
)

/** What needs the owner's eye now: errors in the last hour, complaints with no answer, a screen slower than 3 s on average. */
export function launchAlerts(rows: HourRow[], open: { unansweredComplaints: number; slowScreens: number }): ('ERRORS_NOW' | 'COMPLAINTS_WAITING' | 'SLOW_SCREENS')[] {
  const out: ('ERRORS_NOW' | 'COMPLAINTS_WAITING' | 'SLOW_SCREENS')[] = []
  if ((rows[rows.length - 1]?.errors ?? 0) > 0) out.push('ERRORS_NOW')
  if (open.unansweredComplaints > 0) out.push('COMPLAINTS_WAITING')
  if (open.slowScreens > 0) out.push('SLOW_SCREENS')
  return out
}
