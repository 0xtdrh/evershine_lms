/**
 * «الطوابير» (docs/design-waiting-list.md §2, batch 2) — pure: what one queue needs from the desk, safe for the browser.
 * A queue = one course level in one place. Engine: lib/waiting/queues.ts.
 */
import { z } from 'zod'
import { cityOf } from '@/lib/places/egypt'

export interface WaitingSettings {
  /** children needed to open a new group when no group policy says it */
  defaultNeeded: number
  /** levelId → children needed for this level (wins over everything) */
  needed: Record<string, number>
  /** the city (key of lib/places/egypt.ts) of a place that has none written */
  city: string
  /** a family that waits is called every so many days */
  callDays: number
}
export const DEFAULT_WAITING: WaitingSettings = { defaultNeeded: 5, needed: {}, city: 'hurghada', callDays: 30 }
const count = z.number().int().min(1).max(50)
const days = z.number().int().min(7).max(120)
export const waitingSettingsSchema = z.object({ defaultNeeded: count.optional(), callDays: days.optional(), needed: z.record(z.string().max(40), count.nullable()).optional(), city: z.string().refine((c) => !!cityOf(c), { message: 'Unknown city · مدينة مش معروفة' }).optional() })

/** Saved over the defaults; a level set to null goes back to the general rule. */
export function mergeWaiting(old: Partial<WaitingSettings> | null | undefined, next?: z.infer<typeof waitingSettingsSchema>): WaitingSettings {
  const ok = (n: unknown): n is number => count.safeParse(n).success
  const needed: Record<string, number> = {}
  for (const [k, v] of Object.entries({ ...(old?.needed ?? {}), ...(next?.needed ?? {}) })) if (ok(v)) needed[k] = v
  const d = next?.defaultNeeded ?? old?.defaultNeeded
  const city = next?.city ?? old?.city
  const call = next?.callDays ?? old?.callDays
  return { callDays: days.safeParse(call).success ? call! : DEFAULT_WAITING.callDays, defaultNeeded: ok(d) ? d : DEFAULT_WAITING.defaultNeeded, needed, city: cityOf(city) ? city! : DEFAULT_WAITING.city }
}

/** How many open a group: the level's own number > the minimum of the group policies > the general number. */
export const neededFor = (s: WaitingSettings, levelId: string | null, policyMin: number | null) => (levelId ? s.needed[levelId] : undefined) ?? policyMin ?? s.defaultNeeded

/**
 * READY = enough for a new group · SEATS = an open group has room · LEVEL = the level is not decided · FILLING = still short.
 * The free seats go first: 5 wait and 2 seats are free → seat those two, the three left do not make a group.
 */
export type QueueState = 'READY' | 'SEATS' | 'LEVEL' | 'FILLING'
export const QUEUE_ORDER: Record<QueueState, number> = { READY: 0, SEATS: 1, LEVEL: 2, FILLING: 3 }

/** `free` = free seats in the open groups of the level; null = a group with no limit. `waiting` = children without an open offer. */
export function queueState(q: { levelId: string | null; waiting: number; needed: number; free: number | null }): QueueState {
  if (!q.levelId) return 'LEVEL'
  if (q.free !== null && q.waiting - q.free >= q.needed) return 'READY'
  if (q.waiting > 0 && (q.free === null || q.free > 0)) return 'SEATS'
  return 'FILLING'
}

/** The ones that need work first; inside a state the longest line, then the longest wait. */
export const byWork = (a: { state: QueueState; waiting: number; longest: number }, b: typeof a) =>
  QUEUE_ORDER[a.state] - QUEUE_ORDER[b.state] || b.waiting - a.waiting || b.longest - a.longest

/** A group a new child can still join: its first month, not started or started in the last two weeks. */
export const JOIN_DAYS = 14
export const stillOpen = (g: { cycle: number; startDate: Date | null }, now: Date) =>
  g.cycle === 1 && (!g.startDate || now.getTime() - g.startDate.getTime() <= JOIN_DAYS * 86_400_000)

/** A queue, as far as joining two of them needs to know. `own` = a TechNova branch (a partner's children never mix, an online place is not a branch). */
export interface JoinSide { key: string; campusId: string; levelId: string | null; waiting: number; needed: number; state: QueueState; own: boolean; city: string }

/**
 * Two short queues of the same level in two branches of ONE city that make a group together (owner 14/12: only the same city).
 * Told on the longer one (that is where the group would be): the shortest help that is enough, else the longest queue.
 */
export function joinWith<T extends JoinSide>(q: JoinSide, all: T[]): T | null {
  const short = (x: JoinSide) => x.own && !!x.levelId && x.state === 'FILLING' && x.waiting > 0
  if (!short(q)) return null
  const can = all.filter((x) => x.campusId !== q.campusId && x.levelId === q.levelId && x.city === q.city && short(x) && x.waiting + q.waiting >= q.needed
    && (q.waiting > x.waiting || (q.waiting === x.waiting && q.key < x.key)))
  return can.sort((a, b) => a.waiting - b.waiting)[0] ?? null
}

/** The address of a queue: place . course . level ('-' = not decided). */
export const queueKey = (campusId: string, subjectId: string, levelId: string | null) => `${campusId}.${subjectId}.${levelId ?? '-'}`
export function parseQueueKey(key: string): { campusId: string; subjectId: string; levelId: string | null } | null {
  const p = key.split('.')
  return p.length === 3 && p.every((x) => /^[\w-]{1,40}$/.test(x)) ? { campusId: p[0], subjectId: p[1], levelId: p[2] === '-' ? null : p[2] } : null
}
