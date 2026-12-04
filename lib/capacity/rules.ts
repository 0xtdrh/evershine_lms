/**
 * Step 4 leftover (owner 4/12 «محتاجين نطورها اكتر» → room utilisation) — pure maths (tests/capacity-rules.test.ts).
 * ROOMS: hours booked a week (BRANCH sessions of running groups) ÷ hours open a week (rooms that day × working hours,
 *   working days / hours = the CRM working hours setting). A place with no rooms set (mode NONE) has no %.
 * SEATS: a group's seats = its limit (maxStudents), else the smallest room it uses (FIXED places), else unknown.
 *   Empty seats × the monthly price = income the group could still take.
 */

export interface WorkHours { days: number[]; from: number; to: number }
export interface SlotUse { dayOfWeek: number; time: string; minutes: number }

const r1 = (n: number) => Math.round(n * 10) / 10
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return (h || 0) * 60 + (m || 0) }

/** Open room-hours each weekday (0 = Sunday). */
export function openHours(roomsPerDay: number[], wh: WorkHours): number[] {
  const len = Math.max(0, wh.to - wh.from)
  return Array.from({ length: 7 }, (_, d) => (wh.days.includes(d) ? Math.max(0, roomsPerDay[d] ?? 0) * len : 0))
}

/** Booked hours each weekday. */
export function bookedHours(slots: SlotUse[]): number[] {
  const out = Array(7).fill(0)
  for (const s of slots) if (s.dayOfWeek >= 0 && s.dayOfWeek <= 6) out[s.dayOfWeek] += s.minutes / 60
  return out.map(r1)
}

/** Most sessions at the same moment each weekday (to see if a day is full at its busiest hour). */
export function peakAtOnce(slots: SlotUse[]): number[] {
  return Array.from({ length: 7 }, (_, d) => {
    const day = slots.filter((s) => s.dayOfWeek === d)
    let peak = 0
    for (const a of day) {
      const t = toMin(a.time)
      peak = Math.max(peak, day.filter((b) => toMin(b.time) <= t && t < toMin(b.time) + b.minutes).length)
    }
    return peak
  })
}

export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null)

export interface PlaceUse {
  open: number[]; booked: number[]; peak: number[]; rooms: number[]
  openWeek: number; bookedWeek: number; usePct: number | null
  /** weekdays where the busiest hour uses every room */
  fullDays: number[]
  /** open weekdays used under 30% */
  quietDays: number[]
}
export function placeUse(roomsPerDay: number[], slots: SlotUse[], wh: WorkHours): PlaceUse {
  const open = openHours(roomsPerDay, wh), booked = bookedHours(slots), peak = peakAtOnce(slots)
  const openWeek = r1(open.reduce((a, x) => a + x, 0)), bookedWeek = r1(booked.reduce((a, x) => a + x, 0))
  const fullDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => (roomsPerDay[d] ?? 0) > 0 && peak[d] >= roomsPerDay[d])
  return {
    open, booked, peak, rooms: roomsPerDay, openWeek, bookedWeek, usePct: pct(bookedWeek, openWeek), fullDays,
    // a day full at its busiest hour is not «quiet», even when the rest of it is empty
    quietDays: [0, 1, 2, 3, 4, 5, 6].filter((d) => open[d] > 0 && !fullDays.includes(d) && (pct(booked[d], open[d]) ?? 0) < 30),
  }
}

export interface SeatRow { groupId: string; seats: number | null; students: number; empty: number | null; fillPct: number | null; price: number | null; missed: number | null }
export function seatRow(g: { groupId: string; maxStudents: number | null; smallestRoom: number | null; students: number; price: number | null }): SeatRow {
  const seats = g.maxStudents ?? g.smallestRoom ?? null
  const empty = seats != null ? Math.max(0, seats - g.students) : null
  return {
    groupId: g.groupId, seats, students: g.students, empty, fillPct: seats ? pct(Math.min(g.students, seats), seats) : null,
    price: g.price, missed: empty != null && g.price != null ? Math.round(empty * g.price) : null,
  }
}

export function seatTotals(rows: SeatRow[]) {
  const known = rows.filter((r) => r.seats != null)
  const seats = known.reduce((a, r) => a + (r.seats ?? 0), 0), filled = known.reduce((a, r) => a + Math.min(r.students, r.seats ?? 0), 0)
  return { groups: rows.length, unknown: rows.length - known.length, seats, filled, empty: seats - filled, fillPct: pct(filled, seats), missed: rows.reduce((a, r) => a + (r.missed ?? 0), 0) }
}
