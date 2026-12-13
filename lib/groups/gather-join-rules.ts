/**
 * «نستنى ونجمّع» + the families' vote on the time (owner 13/12, docs/design-incomplete-groups.md pieces 2 + 3) — pure rules,
 * tests/gather-join.test.ts. Engine: lib/groups/gather-join.ts.
 */

import { z } from 'zod'

export interface VoteSlot { dayOfWeek: number; time: string; mode?: string; roomId?: string }
/** T = the time of the group they join · J = the time of the group that joins · X = another time staff added */
export type OptionId = 'T' | 'J' | 'X'
export interface VoteOption { id: OptionId; slots: VoteSlot[] }

export const WISHES = ['WAIT', 'OTHER', 'STOP'] as const
export type Wish = (typeof WISHES)[number]
export interface VoteAnswer { studentId: string; picks: string[]; wish?: string | null }

const slotSchema = z.object({ dayOfWeek: z.number().int().min(0).max(6), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })
const groupId = z.string().min(5).max(40)
/** What staff do from «incomplete groups». */
export const joinActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('PLAN'), groupId, withId: groupId }),
  z.object({ action: z.literal('UNDO'), groupId }),
  z.object({ action: z.literal('PROPOSE'), groupId, extra: z.array(slotSchema).min(1).max(7).nullish(), drop: z.array(z.enum(['T', 'J', 'X'])).max(2).default([]) }),
])

/** One family's answer (what answerSchema lets through). */
export interface AnswerInput { gatheringId: string; studentId: string; picks: string[]; wish?: Wish | null; toGroupId?: string | null; note?: string | null }

/** Either every time that suits, or «none suits» with what the family wants instead. */
export const answerSchema = z.object({
  gatheringId: z.string().min(5).max(40), studentId: z.string().min(5).max(40),
  picks: z.array(z.enum(['T', 'J', 'X'])).max(3).default([]), wish: z.enum(WISHES).nullish(),
  toGroupId: z.string().max(40).nullish(), note: z.string().trim().max(200).nullish(),
}).refine((v) => v.picks.length > 0 !== !!v.wish, { message: 'Choose the times that suit, or one of the other choices · اختار المواعيد المناسبة، أو حل من الحلول التانية' })
  .refine((v) => v.wish !== 'OTHER' || !!v.toGroupId, { message: 'Choose the group · اختار الجروب' })

export interface ProposeInput { extra?: VoteSlot[] | null; drop?: OptionId[] }

export const sameTimes = (a: VoteSlot[], b: VoteSlot[]) => {
  const key = (s: VoteSlot[]) => s.map((x) => `${x.dayOfWeek}-${x.time}`).sort().join('|')
  return key(a) === key(b)
}

/**
 * The time that suits the most families. `options` is in the order of preference (the group that already exists first):
 * a tie keeps the earlier one. No answer = every time suits (they get the final time). `out` = whom it does not suit.
 */
export function voteResult(options: { id: string }[], voters: string[], answers: VoteAnswer[]): { chosen: string | null; fits: string[]; out: { studentId: string; wish: Wish }[]; counts: Record<string, number> } {
  const by = new Map(answers.map((a) => [a.studentId, a]))
  const suits = (s: string, id: string) => { const a = by.get(s); return !a || a.picks.includes(id) }
  const counts = Object.fromEntries(options.map((o) => [o.id, voters.filter((v) => suits(v, o.id)).length]))
  const best = options.reduce<{ id: string } | null>((m, o) => (!m || counts[o.id] > counts[m.id] ? o : m), null)
  if (!best) return { chosen: null, fits: voters, out: [], counts }
  const fits = voters.filter((v) => suits(v, best.id))
  const out = voters.filter((v) => !suits(v, best.id)).map((studentId) => ({ studentId, wish: (WISHES as readonly string[]).includes(by.get(studentId)?.wish ?? '') ? (by.get(studentId)!.wish as Wish) : 'WAIT' as const }))
  return { chosen: best.id, fits, out, counts }
}

/** Whom the families' vote already showed that this time does not suit. Another time later = they may be asked again. */
export function refusedTime(votes: { options: VoteOption[]; answers: VoteAnswer[] }[], slots: VoteSlot[]): string[] {
  return votes.flatMap((v) => {
    const now = v.options.find((o) => sameTimes(o.slots, slots))
    return now ? v.answers.filter((a) => !a.picks.includes(now.id)).map((a) => a.studentId) : []
  })
}

/** May this group be waited for? `ready` = the day its month ends (null = it waits too, ready now). */
export function canJoin(i: { seats: number; expected: number; max: number | null; ready: string | null; lastDay: string }): boolean {
  if (i.expected <= 0) return false
  if (i.max !== null && i.expected + i.seats > i.max) return false
  return i.ready === null || i.ready <= i.lastDay
}
