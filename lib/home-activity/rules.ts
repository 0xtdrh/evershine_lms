/**
 * S639 «do it at home» (owner 9/12, docs/design-parent-portal-top4.md) — pure rules. A curriculum session may carry a
 * 5-minute activity for the parent with the child + one question to ask; written by curriculum editors (owner: «انت
 * ايه رايك» → editors only, same quality in every group); the instructor may only switch it off for his group.
 * Tested in tests/home-activity.test.ts.
 */

import { z } from 'zod'

export interface HomeActivity { textAr: string; textEn?: string | null; askAr?: string | null; askEn?: string | null }

const t = (max: number) => z.string().trim().max(max)
export const homeActivitySchema = z.object({
  textAr: t(600).min(5),
  textEn: t(600).nullish(),
  askAr: t(200).nullish(),
  askEn: t(200).nullish(),
})

/** Stored JSON → a clean activity, or null (bad / empty data never reaches a family). */
export function readHomeActivity(raw: unknown): HomeActivity | null {
  const p = homeActivitySchema.safeParse(raw)
  if (!p.success) return null
  const v = p.data
  return { textAr: v.textAr, textEn: v.textEn || null, askAr: v.askAr || null, askEn: v.askEn || null }
}

/** The group's «off» list (JSON number[]) → a set. */
export function offSet(raw: unknown): Set<number> {
  return new Set(Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [])
}

/** Switch one session number on / off in the list (sorted, no repeats). */
export function toggleOff(raw: unknown, n: number, off: boolean): number[] {
  const s = offSet(raw)
  if (off) s.add(n)
  else s.delete(n)
  return [...s].sort((a, b) => a - b)
}
