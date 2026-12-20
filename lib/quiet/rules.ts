/**
 * S1353 (owner 20/12): ONE «no messages at night» setting for every automatic message to a family — on / off and from / to
 * (Cairo time, 02:00–08:00 unless changed). Pure rules, tests: tests/quiet-hours.test.ts. The server part: ./engine.ts.
 */
import { z } from 'zod'
import { cairoOffsetHours } from '@/lib/dates/cairo'

export interface QuietSettings { on: boolean; from: string; to: string }
export const QUIET_DEFAULTS: QuietSettings = { on: true, from: '02:00', to: '08:00' }
export const QUIET_ROLES = new Set(['PARENT', 'GUARDIAN', 'STUDENT'])
/** A child waiting at the door, or somebody changed the sign-in number: these always ring. */
export const QUIET_EXEMPT = new Set(['PICKUP', 'PICKUP_LATE'])

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Write the time as 02:00 · اكتب الساعة زي 02:00')
export const quietSchema = z.object({ on: z.boolean(), from: time, to: time })
  .refine((v) => v.from !== v.to, { path: ['to'], message: 'The end must differ from the start · النهاية لازم تختلف عن البداية' })

/** What is stored may be old or broken: anything unreadable falls back to the default. */
export function cleanQuiet(v: unknown): QuietSettings {
  const p = quietSchema.safeParse({ ...QUIET_DEFAULTS, ...(v && typeof v === 'object' ? v : {}) })
  return p.success ? (p.data as QuietSettings) : QUIET_DEFAULTS
}

const DAY = 1440
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const mod = (n: number) => ((n % DAY) + DAY) % DAY
const cairoMinute = (at: Date) => mod(Math.floor(at.getTime() / 60_000) + cairoOffsetHours(at) * 60)

/** The hours may pass midnight (22:00–08:00) or not (02:00–08:00). The end itself is already allowed. */
export function isQuiet(s: QuietSettings, at: Date = new Date()): boolean {
  return s.on && mod(cairoMinute(at) - mins(s.from)) < mod(mins(s.to) - mins(s.from))
}

/** Is this notification kept silent on this person's phone now? */
export const quietFor = (s: QuietSettings, role: string | undefined, type: string, at: Date = new Date()) =>
  !!role && QUIET_ROLES.has(role) && !QUIET_EXEMPT.has(type) && isQuiet(s, at)

/** The last night that ended: its start, its end and how many minutes ago it ended. */
export function lastNight(s: QuietSettings, at: Date = new Date()): { start: Date; end: Date; minutesAgo: number } {
  const minutesAgo = mod(cairoMinute(at) - mins(s.to))
  const end = new Date((Math.floor(at.getTime() / 60_000) - minutesAgo) * 60_000)
  return { start: new Date(end.getTime() - mod(mins(s.to) - mins(s.from)) * 60_000), end, minutesAgo }
}
