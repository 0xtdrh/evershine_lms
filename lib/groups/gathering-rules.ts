/**
 * Incomplete group at month end (owner 13/12, docs/design-incomplete-groups.md) — pure rules, tests/gathering.test.ts.
 * Engine: lib/groups/gathering.ts. Only groups that HAVE a minimum (group policies) are touched.
 */

import { byTurn } from '@/lib/waiting/rules'
import { z } from 'zod'
import { daysBetween } from './start-rules'

export const gatherSettingsSchema = z.object({
  on: z.boolean(),
  /** one waiting family has this long to answer before the seat goes to the next */
  offerHours: z.number().int().min(2).max(168),
  /** the longest the families wait before a manager must decide */
  maxWaitDays: z.number().int().min(1).max(60),
  /** missing at most this many → the month starts and the seat is filled meanwhile (0 = always wait) */
  runIfMissing: z.number().int().min(0).max(10),
})
export type GatherSettings = z.infer<typeof gatherSettingsSchema>
export const GATHER_DEFAULTS: GatherSettings = { on: true, offerHours: 48, maxWaitDays: 14, runIfMissing: 1 }

/** One child alone is never «a group that runs while we fill it». */
const LEAST_TO_RUN = 2

export type MonthEndPlan = 'NORMAL' | 'RUN' | 'HOLD'

/** What happens to the next month: start as usual, start and fill meanwhile, or wait (no invoices). */
export function monthEndPlan(i: { on: boolean; min: number | null; count: number; runIfMissing: number }): MonthEndPlan {
  if (!i.on || !i.min || i.count <= 0 || i.count >= i.min) return 'NORMAL'
  return i.min - i.count <= i.runIfMissing && i.count >= LEAST_TO_RUN ? 'RUN' : 'HOLD'
}

export interface Answers { yes: number; no: number; pending: number }

/** Early alert: nobody answered = continuing (the same rule as the automatic move). */
export function riskOf(a: Answers, min: number | null): { expected: number; missing: number; atRisk: boolean } {
  const expected = a.yes + a.pending
  const missing = min ? Math.max(0, min - expected) : 0
  return { expected, missing, atRisk: missing > 0 }
}

export interface WaitingEntry { id: string; studentId: string; createdAt: Date; /** 1 = we closed the child's group: first (lib/waiting/rules.ts) */ priority?: number }

/** The next families to ask, oldest first: never asked for this group, not in it, and no more open offers than empty seats. */
export function whoToAsk(entries: WaitingEntry[], i: { missing: number; openOffers: number; asked: string[]; inGroup: string[] }): WaitingEntry[] {
  const asked = new Set(i.asked)
  const seen = new Set(i.inGroup)
  const out: WaitingEntry[] = []
  for (const e of [...entries].sort(byTurn)) {
    if (out.length >= i.missing - i.openOffers) break
    if (asked.has(e.id) || seen.has(e.studentId)) continue
    seen.add(e.studentId) // the same child waiting twice is asked once
    out.push(e)
  }
  return out
}

/** WAIT = still time · DUE = the manager decides · LATE = a day passed with no decision. */
export function waitStage(today: string, waitUntil: string): 'WAIT' | 'DUE' | 'LATE' {
  const past = daysBetween(waitUntil, today)
  return past <= 0 ? 'WAIT' : past === 1 ? 'DUE' : 'LATE'
}

export type Solution = 'FILL' | 'JOIN' | 'GATHER' | 'CALL' | 'START' | 'DECIDE'

/** The one suggested step for staff; the rest stay under «other solutions». */
export function bestSolution(i: { missing: number; openOffers: number; waiting: number; canJoin: number; /** groups it can wait for (gather-join.ts) */ canGather?: number; former: number; due: boolean; startAllowed: boolean }): Solution {
  if (i.openOffers + i.waiting >= i.missing) return 'FILL'
  if (i.canJoin > 0) return 'JOIN'
  if (i.canGather) return 'GATHER'
  if (i.due) return i.startAllowed ? 'START' : 'DECIDE'
  if (i.former > 0) return 'CALL'
  return i.openOffers + i.waiting > 0 ? 'FILL' : 'DECIDE'
}
