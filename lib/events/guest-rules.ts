/**
 * S1331 the guest passport (owner 18/12, docs/design-guest-passport.md) — pure rules: the settings of an event over the
 * company's, who gets a gift, which session is the gift, the discount that shrinks each week, how much was really watched,
 * when the family is followed up and how hot it is. Tests: tests/guest-passport.test.ts. Engine: ./guest-passport.ts.
 */
import { z } from 'zod'

export const GIFTS = ['PART', 'COURSE', 'NONE'] as const
export type Gift = (typeof GIFTS)[number]

const pct = z.number().int().min(1).max(50)
/** One event's own choices; every missing one comes from the company settings. */
export const eventGuestSchema = z.object({
  on: z.boolean().optional(),
  gift: z.enum(GIFTS).optional(),
  reward: z.boolean().optional(),
  rewardPct: pct.optional(),
  rewardDays: z.number().int().min(1).max(60).optional(),
  /** points off the discount every full week (0 = it stays the same) */
  weeklyStep: z.number().int().min(0).max(25).optional(),
  /** the skills of the course the children tried (CourseSkill ids) */
  skillIds: z.array(z.string().max(40)).max(8).optional(),
  /** what the event cost, typed by the manager (else the template's costs, else the team's pay) */
  cost: z.number().min(0).max(10_000_000).optional(),
})
export type EventGuest = z.infer<typeof eventGuestSchema>

export interface GuestSettings {
  on: boolean; gift: Gift; reward: boolean; rewardPct: number; rewardDays: number; weeklyStep: number
  /** the link lives this many days after its last opening */
  linkDays: number
  /** opened but the gift not started: one reminder after this many days */
  remindDays: number
  /** the message goes this many hours after the event is closed */
  sendAfterHours: number
  /** how many times the gift video may be started */
  maxPlays: number
}
export const GUEST_DEFAULTS: GuestSettings = { on: true, gift: 'PART', reward: true, rewardPct: 20, rewardDays: 7, weeklyStep: 5, linkDays: 90, remindDays: 2, sendAfterHours: 1, maxPlays: 10 }

export const guestSettingsSchema = z.object({
  on: z.boolean(), gift: z.enum(GIFTS), reward: z.boolean(), rewardPct: pct, rewardDays: z.number().int().min(1).max(60), weeklyStep: z.number().int().min(0).max(25),
  linkDays: z.number().int().min(7).max(365), remindDays: z.number().int().min(1).max(30), sendAfterHours: z.number().int().min(0).max(72), maxPlays: z.number().int().min(1).max(50),
})
/** A saved value that no longer passes falls back to its default, the others stay. */
export function cleanGuestSettings(raw: unknown): GuestSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = { ...GUEST_DEFAULTS } as Record<string, unknown>
  for (const [k, s] of Object.entries(guestSettingsSchema.shape)) { const v = s.safeParse(r[k]); if (v.success) out[k] = v.data }
  return out as unknown as GuestSettings
}
/** The company's settings with this event's own choices on top. */
export function settingsOf(company: GuestSettings, event: unknown): GuestSettings & { skillIds: string[] } {
  const e = eventGuestSchema.safeParse(event ?? {})
  const v = e.success ? e.data : {}
  return { ...company, ...Object.fromEntries(Object.entries(v).filter(([k, x]) => k !== 'skillIds' && x !== undefined)), skillIds: ('skillIds' in v && v.skillIds) || [] }
}

/** The gift this child gets: never our own student, once per child (from the second event only the stamp). */
export function giftFor(i: { kind: 'GUEST' | 'THANKS'; wanted: Gift; hadGift: boolean; hasVideo: boolean }): { gift: Gift; why: 'OFF' | 'HAD' | 'NO_VIDEO' | null } {
  if (i.kind !== 'GUEST' || i.wanted === 'NONE') return { gift: 'NONE', why: 'OFF' }
  if (i.hadGift) return { gift: 'NONE', why: 'HAD' }
  if (i.wanted === 'PART' && !i.hasVideo) return { gift: 'NONE', why: 'NO_VIDEO' }
  return { gift: i.wanted, why: null }
}

export interface GiftLevel {
  id: string; trackId: string | null; subjectId: string; order: number; minAge: number | null; maxAge: number | null
  /** the published sessions that have a video a family may see, by number */
  sessions: { number: number; blockId: string }[]
}
const fits = (l: GiftLevel, age: number | null) => age === null || ((l.minAge == null || age >= l.minAge) && (l.maxAge == null || age <= l.maxAge))
const firstOf = (l: GiftLevel | undefined) => (l ? [...l.sessions].sort((a, b) => a.number - b.number)[0] ?? null : null)

/**
 * Which session is the gift (owner 18/12): the level test's level → its first session with a video; else the track of the
 * track test, else the event's course, else a level that suits the age → the first session of its first suitable level.
 * A level with no video falls back to the nearest level BEFORE it in the same course that has one. null = no video at all.
 */
export function pickGift(levels: GiftLevel[], i: { age: number | null; levelId?: string | null; trackId?: string | null; subjectId?: string | null }): { levelId: string; blockId: string } | null {
  const ordered = [...levels].sort((a, b) => a.order - b.order)
  const back = (l: GiftLevel | undefined) => {
    if (!l) return null
    for (const x of ordered.filter((y) => y.subjectId === l.subjectId && y.order <= l.order).reverse()) { const s = firstOf(x); if (s) return { levelId: x.id, blockId: s.blockId } }
    return null
  }
  if (i.levelId) { const g = back(ordered.find((l) => l.id === i.levelId)); if (g) return g }
  const first = (list: GiftLevel[], anyAge = false) => {
    for (const l of list) { if (!anyAge && !fits(l, i.age)) continue; const s = firstOf(l); if (s) return { levelId: l.id, blockId: s.blockId } }
    return null
  }
  // the child's own result or the event's course is followed even when the course's ages are a bit off; a guess by age is not
  if (i.trackId) { const t = ordered.filter((l) => l.trackId === i.trackId); const g = first(t) ?? first(t, true); if (g) return g }
  if (i.subjectId) { const t = ordered.filter((l) => l.subjectId === i.subjectId); const g = first(t) ?? first(t, true); if (g) return g }
  return first(ordered)
}

/** The discount now: less every full week since the passport was ready, never under half of the first one. */
/** No automatic message reaches a family at night (22:00–09:00 in Cairo). */
export function isNight(now: Date): boolean {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(now))
  return h >= 22 || h < 9
}

export function rewardNow(start: number | null, step: number | null, readyAt: Date | null, now: Date): number | null {
  if (!start) return null
  if (!readyAt || !step) return start
  const weeks = Math.max(0, Math.floor((now.getTime() - readyAt.getTime()) / (7 * 86_400_000)))
  return Math.max(Math.ceil(start / 2), start - step * weeks)
}
/** When the discount gets smaller next (null = it already reached its lowest, or it does not shrink). */
export function nextDrop(start: number | null, step: number | null, readyAt: Date | null, now: Date): { pct: number; at: Date } | null {
  const cur = rewardNow(start, step, readyAt, now)
  if (cur === null || !readyAt || !step) return null
  const at = new Date(readyAt.getTime() + (Math.max(0, Math.floor((now.getTime() - readyAt.getTime()) / (7 * 86_400_000))) + 1) * 7 * 86_400_000)
  const next = rewardNow(start, step, readyAt, at)!
  return next < cur ? { pct: next, at } : null
}

export const DONE_PCT = 90
/**
 * How much of the gift was really watched. The page says a percent; nobody can have watched more than the time that passed
 * since he pressed play (at double speed), so a made-up «100%» one second later counts as almost nothing.
 */
export function believedPct(i: { claimed: number; before: number; startedAt: Date | null; now: Date; durationSec: number | null }): number {
  const claimed = Math.max(0, Math.min(100, Math.floor(Number(i.claimed) || 0)))
  if (!i.startedAt) return i.before
  const dur = i.durationSec && i.durationSec > 0 ? i.durationSec : 180 // a link of another site: we do not know its length
  const most = Math.floor((((i.now.getTime() - i.startedAt.getTime()) / 1000 + 5) * 2 * 100) / dur)
  return Math.max(i.before, Math.min(claimed, most, 100))
}

export interface FollowFacts { openedAt: Date | null; giftStartAt: Date | null; giftDoneAt: Date | null; trialAt: Date | null; callAt: Date | null; followedAt: Date | null; gift: string; registered: boolean; readyAt: Date | null }
export type Heat = 'HOT' | 'WARM' | 'COLD' | 'DONE'
/** HOT = call today (asked for a trial / a call, or finished the gift) · WARM = opened it · COLD = not opened · DONE = called or registered. */
export function heatOf(f: FollowFacts): Heat {
  if (f.registered) return 'DONE'
  const last = Math.max(0, ...[f.giftDoneAt, f.trialAt, f.callAt].map((d) => d?.getTime() ?? 0))
  if (last) return f.followedAt && f.followedAt.getTime() >= last ? 'DONE' : 'HOT'
  if (f.followedAt) return 'DONE'
  return f.openedAt ? 'WARM' : 'COLD'
}
/** One reminder: opened, has a gift, never started it, N days after the opening. */
export const reminderDue = (f: FollowFacts & { remindedAt: Date | null }, days: number, now: Date) =>
  !f.registered && !f.remindedAt && !f.followedAt && f.gift === 'PART' && !!f.openedAt && !f.giftStartAt && now.getTime() - f.openedAt.getTime() >= days * 86_400_000

/** «يوسف م.» — the first name and one letter of the family name (the page opens without an account). */
export function shortName(first: string, last?: string | null): string {
  const parts = first.trim().split(/\s+/)
  const l = (last ?? parts.slice(1).join(' ')).trim()
  return l ? `${parts[0]} ${[...l][0]}.` : parts[0]
}

/** The same child, written a little differently (spaces, أ / ا, ة / ه, ى / ي, small / capital letters): first names only. */
export function sameFirstName(a: string, b: string): boolean {
  const n = (s: string) => s.trim().toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').split(/\s+/)[0]
  return !!n(a) && n(a) === n(b)
}

/** What an event brought: the steps from «came» to «registered» and the money, beside its cost. */
export function eventYield(rows: { opened: boolean; started: boolean; done: boolean; registered: boolean; money: number }[], cost: number) {
  const n = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length
  const registered = n((r) => r.registered)
  const money = Math.round(rows.reduce((s, r) => s + r.money, 0) * 100) / 100
  return { guests: rows.length, opened: n((r) => r.opened), started: n((r) => r.started), done: n((r) => r.done), registered, money, cost: Math.round(cost * 100) / 100, pct: rows.length ? Math.round((registered / rows.length) * 100) : null }
}
