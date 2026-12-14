/**
 * «جاهزين تبدأوا؟» (docs/design-waiting-list.md, batch 2 piece 2) — pure: the best times for a new group of a queue, and
 * what the families' answers mean. Engine: lib/waiting/polls.ts. Tests: tests/waiting-times.test.ts.
 */
import { z } from 'zod'
import { bandOf } from '@/lib/register/wish'

export interface TimeSlot { dayOfWeek: number; time: string; roomId?: string }
export interface WantedTimes { studentId: string; days: number[]; band: string }
/** Why a time cannot be used. */
export type Block = { kind: 'ROOM'; with: string }
export interface Candidate { slots: TimeSlot[]; block: Block | null; teachers: string[] }
export interface Suggestion { slots: TimeSlot[]; fits: number; teachers: string[] }

/** Days of a week that go together for 1, 2 or 3 sessions: never Friday, at least one free day between two sessions. */
export function dayPatterns(perWeek: number): number[][] {
  const days = [6, 0, 1, 2, 3, 4] // the Egyptian week; index = distance
  if (perWeek <= 1) return days.map((d) => [d])
  if (perWeek >= 3) return [[6, 1, 3], [0, 2, 4]]
  return days.flatMap((a, i) => days.slice(i + 2, i + 5).map((b) => [a, b]))
}
/** The start hours that are tried, the most convenient for school children first. */
export const HOURS = ['17:00', '16:00', '18:00', '19:00', '15:00', '14:00', '12:00', '11:00', '10:00'] as const

export const allTimes = (perWeek: number): TimeSlot[][] => HOURS.flatMap((time) => dayPatterns(perWeek).map((days) => days.map((dayOfWeek) => ({ dayOfWeek, time }))))

/** Sessions a week of a level: its sessions over its months (4 weeks a month), 1 to 3. */
export const perWeek = (l: { numberOfSessions: number; numberOfMonths: number }) => Math.min(3, Math.max(1, Math.round(l.numberOfSessions / Math.max(1, l.numberOfMonths) / 4)))

/** Does it suit a child who told us his days? Every session on one of his days (he may name fewer days than the group has). */
export function suits(w: Pick<WantedTimes, 'days' | 'band'>, slots: TimeSlot[]): boolean {
  const ok = (s: TimeSlot) => w.days.includes(s.dayOfWeek) && bandOf(s.time) === w.band
  return w.days.length < slots.length ? slots.some(ok) : slots.every(ok)
}

/**
 * The best three: a time with a free qualified instructor first, then the one that suits the most children, then the hour.
 * `skipped` = the better time that a busy room took from us, so the desk sees why it is not there.
 */
export function rankTimes(cands: Candidate[], wanted: WantedTimes[], take = 3): { best: Suggestion[]; skipped: { slots: TimeSlot[]; with: string } | null } {
  const scored = cands.map((c, i) => ({ c, i, fits: wanted.filter((w) => suits(w, c.slots)).length }))
  const better = (a: (typeof scored)[number], b: (typeof scored)[number]) => Number(b.c.teachers.length > 0) - Number(a.c.teachers.length > 0) || b.fits - a.fits || a.i - b.i
  const sorted = [...scored].sort(better)
  const free = sorted.filter((x) => !x.c.block)
  const best: typeof free = []
  const days = (x: (typeof scored)[number]) => x.c.slots.map((s) => s.dayOfWeek).join()
  // three answers that differ: other days first, then whatever is left
  for (const x of free) if (best.length < take && !best.some((b) => days(b) === days(x))) best.push(x)
  const top = sorted[0]
  return {
    best: best.map((x) => ({ slots: x.c.slots, fits: x.fits, teachers: x.c.teachers })),
    skipped: top?.c.block ? { slots: top.c.slots, with: top.c.block.with } : null,
  }
}

// ── the families' answers ───────────────────────────────────────────────────

export const POLL_IDS = ['A', 'B', 'C'] as const
export interface PollOption { id: string; slots: TimeSlot[] }
export interface PollAnswer { studentId: string; picks: string[] }

/** The option the most children confirmed (a tie keeps the first). Only children who still wait count; no answer = not confirmed. */
export function pollResult(options: PollOption[], waiting: string[], answers: PollAnswer[]) {
  const live = answers.filter((a) => waiting.includes(a.studentId))
  const counts = Object.fromEntries(options.map((o) => [o.id, live.filter((a) => a.picks.includes(o.id)).length]))
  const best = options.reduce<PollOption | null>((m, o) => (!m || counts[o.id] > counts[m.id] ? o : m), null)
  return { counts, best, confirmed: best ? counts[best.id] : 0, answered: live.length }
}

const slot = z.object({ dayOfWeek: z.number().int().min(0).max(6), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), roomId: z.string().max(40).optional() })
export const askSchema = z.object({ key: z.string().max(130), options: z.array(z.array(slot).min(1).max(7)).min(1).max(3), hours: z.number().int().min(12).max(168).default(72) })
const id = z.string().min(5).max(40)
export const pollAnswerSchema = z.object({ pollId: id, studentId: id, picks: z.array(z.enum(POLL_IDS)).max(3) })
/** what the schemas let through */
export interface AskInput { key: string; options: TimeSlot[][]; hours: number }
export interface PollAnswerInput { pollId: string; studentId: string; picks: string[] }

export const pollPatchSchema = z.union([pollAnswerSchema, z.object({ pollId: id, close: z.literal(true) })])
