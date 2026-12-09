/**
 * S638 «pick-up the child safely» (owner 9/12, docs/design-parent-portal-top4.md §2) — pure rules.
 * Owner: pickup is a must up to 8 years (a setting); an older child may leave alone when the family allowed it.
 * Online and recorded sessions have no pickup. Tested in tests/pickup.test.ts.
 */

import { z } from 'zod'

/** offPlaces (owner 9/12): places where pickup is switched off (a partner school hands the child over itself). */
export interface PickupSettings { on: boolean; maxAge: number; alertMinutes: number; maxPeople: number; offPlaces: string[] }
export const PICKUP_DEFAULTS: PickupSettings = { on: true, maxAge: 8, alertMinutes: 20, maxPeople: 4, offPlaces: [] }

export const pickupSettingsSchema = z.object({
  on: z.boolean().optional(),
  maxAge: z.number().int().min(3).max(18).optional(),
  alertMinutes: z.number().int().min(5).max(120).optional(),
  offPlaces: z.array(z.string().min(5).max(40)).max(200).optional(),
})

/** Is pickup used in this place? */
export const pickupOnAt = (s: PickupSettings, campusId: string | null | undefined) => s.on && !(campusId && s.offPlaces.includes(campusId))

export function mergePickup(raw: Partial<PickupSettings> | null | undefined): PickupSettings {
  const p = pickupSettingsSchema.safeParse(raw ?? {})
  return { ...PICKUP_DEFAULTS, ...(p.success ? p.data : {}), maxPeople: PICKUP_DEFAULTS.maxPeople }
}

/** Whole years between a birth date (YYYY-MM-DD) and a day (YYYY-MM-DD). */
export function ageYears(dob: string, day: string): number {
  const [by, bm, bd] = dob.slice(0, 10).split('-').map(Number)
  const [y, m, d] = day.split('-').map(Number)
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

/** Must someone collect him? Up to the pickup age: always. Older: unless the family allowed him to leave alone. */
export function needsPickup(age: number, maxAge: number, walksAlone: boolean): boolean {
  return age <= maxAge || !walksAlone
}

/** «May leave alone» can only be switched on above the pickup age. */
export const mayWalkAlone = (age: number, maxAge: number) => age > maxAge

/** Arabic / Persian digits → Latin, spaces and dashes out, +20 / 0020 → 0. */
export function cleanPhone(raw: string): string {
  const latin = raw.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
  let p = latin.replace(/[\s\-()]/g, '')
  if (p.startsWith('+20')) p = '0' + p.slice(3)
  else if (p.startsWith('0020')) p = '0' + p.slice(4)
  return p
}

export const personSchema = z.object({
  name: z.string().trim().min(2).max(80),
  relation: z.string().trim().min(2).max(40),
  phone: z.string().trim().max(20).transform(cleanPhone).refine((p) => /^01[0125]\d{8}$/.test(p), { message: 'Egyptian mobile 01xxxxxxxxx · موبايل مصري' }),
})

/** Ended, nobody came, the alert time passed, not alerted yet. */
export function isLate(log: { endedAt: Date; handedAt: Date | null; alertedAt: Date | null }, now: Date, minutes: number): boolean {
  return !log.handedAt && !log.alertedAt && now.getTime() - log.endedAt.getTime() >= minutes * 60_000
}
