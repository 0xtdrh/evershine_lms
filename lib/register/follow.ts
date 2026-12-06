/**
 * Registration د6 «the follow-up» (6/12, design in docs/design-registration-process.md) — pure rules, safe for tests.
 * Engine: lib/register/follow-engine.ts.
 * - «help me choose»: one call task per family every HELP_ME_EVERY_H hours.
 * - S417 «finish your registration»: a family that stopped, once, RESUME_AFTER_H hours after its last step, within a week.
 * - S421 the queue moves by itself: a freed seat is offered to the first family in line for N hours, then to the next.
 * - S422 where people stop: per way in (family account / branch desk).
 */
import { z } from 'zod'

export const HELP_ME_EVERY_H = 24
export const RESUME_AFTER_H = 24
export const RESUME_WITHIN_DAYS = 7

export const helpMeSchema = z.object({
  /** 1 who? · 2 what and when? · 3 confirm */
  step: z.number().int().min(1).max(3),
  note: z.string().trim().max(300).nullish(),
})
export type HelpMeInput = z.infer<typeof helpMeSchema>

const H = 3_600_000

/** A new «help me choose» call task, or the family asked less than a day ago (the team already has it)? */
export const helpMeAllowed = (lastAt: Date | null, now: Date) => !lastAt || now.getTime() - lastAt.getTime() >= HELP_ME_EVERY_H * H

/** S417: time to send «finish your registration»? Signed-in families only (the visitor has no account to come back to). */
export function resumeDue(r: { guardianId: string | null; finishedAt: Date | null; remindedAt: Date | null; stepAt: Date | null; createdAt: Date }, now: Date): boolean {
  if (!r.guardianId || r.finishedAt || r.remindedAt || !r.stepAt) return false
  if (now.getTime() - r.stepAt.getTime() < RESUME_AFTER_H * H) return false
  return now.getTime() - r.createdAt.getTime() <= RESUME_WITHIN_DAYS * 24 * H
}

// ── S421 ─────────────────────────────────────────────────────────────────────

export type QueueEntry = { id: string; createdAt: Date; offeredAt: Date | null; offerUntil: Date | null; family: boolean }

/** An offer still waiting for the family's answer. */
export const offerOpen = (e: Pick<QueueEntry, 'offerUntil'>, now: Date) => !!e.offerUntil && e.offerUntil.getTime() > now.getTime()

/**
 * Who gets the freed seats now: the first entries in line (oldest first) that were never offered a seat, as many as the
 * free seats. `freeSeats` comes from groupSeats, which already counts the open offers as taken (null = no limit = all). An entry the staff added by hand (not from a family booking) stops the line —
 * the staff decide for it (owner question 3 parked; default = staff keep their own entries).
 */
export function whoToOffer(queue: QueueEntry[], freeSeats: number | null, now: Date): string[] {
  const line = [...queue].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  let room = freeSeats ?? line.length
  const out: string[] = []
  for (const e of line) {
    if (room <= 0) break
    if (offerOpen(e, now)) continue
    if (e.offeredAt) continue // offered before and let it pass: never offered again (the family can still ask the branch)
    if (!e.family) break
    out.push(e.id)
    room--
  }
  return out
}

// ── S422 ─────────────────────────────────────────────────────────────────────

export type FunnelRow = { mode: string; step: number; finishedAt: Date | null; remindedAt: Date | null }
export type StepStats = { started: number; step2: number; step3: number; done: number; donePct: number; stoppedAt: [number, number, number]; reminded: number; doneAfterReminder: number }

/** Per way in: how many reached each step, where the others stopped, and how many finished after «finish your registration». */
export function stopsByMode(rows: FunnelRow[]): Record<string, StepStats> {
  const out: Record<string, StepStats> = {}
  for (const mode of [...new Set(rows.map((r) => r.mode))]) {
    const list = rows.filter((r) => r.mode === mode)
    const reached = (n: number) => list.filter((r) => r.step >= n || r.finishedAt).length
    const open = list.filter((r) => !r.finishedAt)
    const done = list.length - open.length
    out[mode] = {
      started: list.length, step2: reached(2), step3: reached(3), done,
      donePct: list.length ? Math.round((done / list.length) * 100) : 0,
      stoppedAt: [1, 2, 3].map((n) => open.filter((r) => Math.min(3, r.step) === n).length) as [number, number, number],
      reminded: list.filter((r) => r.remindedAt).length,
      doneAfterReminder: list.filter((r) => r.remindedAt && r.finishedAt && r.finishedAt > r.remindedAt).length,
    }
  }
  return out
}

// ── S435 ─────────────────────────────────────────────────────────────────────

export type StepArticle = { id: string; key: string | null; category: string; isActive?: boolean; questionEn: string; questionAr: string; answerEn: string; answerAr: string }

/** The help answers shown under a registration step: built-in REG<step>_… for that step; staff-added REGISTER ones on every step. */
export const answersForStep = <T extends StepArticle>(rows: T[], step: number) =>
  rows.filter((a) => a.category === 'REGISTER' && a.isActive !== false && (!a.key || !/^REG\d_/.test(a.key) || a.key.startsWith(`REG${step}_`)))
