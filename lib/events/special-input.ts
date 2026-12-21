/**
 * Events batch 5 — the event's own options and how they are written (no import of ./rules.ts: that file builds the event's
 * form on these). Used through ./special-rules.ts.
 */
import { z } from 'zod'
import { pieceSchema } from './template-rules'

const t = (n: number) => z.string().trim().max(n)

// ── the event's own options ─────────────────────────────────────────────────

export const ticketsSchema = z.object({
  /** S1196: this many children or more in one booking = groupPct off every child */
  groupMin: z.number().int().min(2).max(50).nullish(),
  groupPct: z.number().int().min(1).max(100).nullish(),
  /** brothers and sisters: the dearest child pays all, each other child gets this % off */
  siblingPct: z.number().int().min(1).max(100).nullish(),
  /** seats given free by the desk, paid by a sponsor */
  grants: z.number().int().min(1).max(500).nullish(),
  grantBy: t(120).nullish(),
  /** S1404: the price in 2 or 3 parts before the event (only bookings of partsFrom EGP or more); the last part is due lastDays before */
  parts: z.number().int().min(2).max(3).nullish(),
  partsFrom: z.number().min(0).max(1_000_000).nullish(),
  lastDays: z.number().int().min(1).max(30).nullish(),
})
export type Tickets = z.infer<typeof ticketsSchema>
export const ticketsOf = (raw: unknown): Tickets => { const v = ticketsSchema.safeParse(raw ?? {}); return v.success ? v.data : {} }

export const tripSchema = z.object({
  /** a parent's written yes is needed for every booking */
  permission: z.boolean().default(true),
  meetPlace: t(200).nullish(),
  meetAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish(),
  backAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish(),
  bring: t(500).nullish(),
})
export type Trip = z.infer<typeof tripSchema>
export const tripOf = (e: { kind: string; trip: unknown }): Trip | null => {
  if (e.kind !== 'TRIP') return null
  const v = tripSchema.safeParse(e.trip ?? {})
  return v.success ? v.data : tripSchema.parse({})
}

export const kitSchema = z.object({ on: z.boolean().default(false), items: t(500).nullish(), fee: z.number().min(0).max(10_000).default(0) })
export type Kit = z.infer<typeof kitSchema>
/** Only an online event sends a box to the house. */
export const kitOf = (e: { placeKind: string; kit: unknown }): Kit | null => {
  if (e.placeKind !== 'ONLINE') return null
  const v = kitSchema.safeParse(e.kit ?? {})
  return v.success && v.data.on ? v.data : null
}
export const SHIP_STATES = ['TO_SEND', 'SENT', 'ARRIVED'] as const
export type ShipState = (typeof SHIP_STATES)[number]
export interface Shipping { address: string; phone: string; state: ShipState; ref?: string | null; at?: string | null }

/** One day of a camp: what we want from it, and its own pieces (the run sheet of that day). */
export const dayPlanSchema = z.object({ goal: t(300).nullish(), pieces: z.array(pieceSchema).max(40).default([]) })
export type DayPlan = z.infer<typeof dayPlanSchema>
export const dayPlanOf = (raw: unknown): DayPlan | null => { const v = raw ? dayPlanSchema.safeParse(raw) : null; return v?.success ? v.data : null }

export const PRICE_UNITS = ['ALL', 'DAY', 'PACK'] as const
export type PriceUnit = (typeof PRICE_UNITS)[number]

/** The chosen days of a person (null = every day). */
export const daysOf = (raw: unknown): string[] | null => (Array.isArray(raw) && raw.length ? (raw as string[]) : null)
/** Is this person booked on that day? */
export const onDay = (days: unknown, date: string) => { const d = daysOf(days); return !d || d.includes(date) }
