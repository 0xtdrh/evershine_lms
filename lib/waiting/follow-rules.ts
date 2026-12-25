/**
 * Waiting list, batch 5 «follow-up and numbers» (docs/design-waiting-list.md) — pure: who is due a call, a child who grows out
 * of the course while he waits, the results of a period. Engines: follow.ts, results.ts, workshop.ts.
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'
import { MAX_MISSED, type LeaveReason } from './rules'

const DAY = 86_400_000

/** One call a month (setting `callDays`): counted from the last time we really talked, else from the day he joined. */
export const callDue = (e: { createdAt: Date; missedOffers: number; talkedAt: Date | null }, callDays: number, now: Date) =>
  e.missedOffers >= MAX_MISSED || now.getTime() - Math.max(e.createdAt.getTime(), e.talkedAt?.getTime() ?? 0) >= callDays * DAY

/** He passes the oldest age of the course: NOW = already older, SOON = within two months. `maxAge` 12 = until the 13th birthday. */
export const AGE_SOON_DAYS = 60
export function ageOut(dob: Date | null, maxAge: number | null, now: Date): 'NOW' | 'SOON' | null {
  if (!dob || maxAge == null) return null
  const end = new Date(dob)
  end.setUTCFullYear(end.getUTCFullYear() + maxAge + 1)
  const left = end.getTime() - now.getTime()
  return left <= 0 ? 'NOW' : left <= AGE_SOON_DAYS * DAY ? 'SOON' : null
}

// ── results of a period ──────────────────────────────────────────────────────
export interface ResultRow { createdAt: Date; status: string; placedAt: Date | null; leftAt: Date | null; leftReason: string | null }
export const RESULT_DAYS = [30, 90, 180, 365] as const

/** What happened since `from`: joined, got a seat (with the average days of waiting), left and why. Closing a double row is not «left». */
export function resultsOf(rows: ResultRow[], from: Date) {
  const placed = rows.filter((r) => r.status === 'PLACED' && r.placedAt && r.placedAt >= from)
  const left = rows.filter((r) => r.status === 'CANCELLED' && r.leftAt && r.leftAt >= from && r.leftReason !== 'SAME_WAIT')
  const by = new Map<string, number>()
  for (const r of left) by.set(r.leftReason ?? '', (by.get(r.leftReason ?? '') ?? 0) + 1)
  const days = placed.map((r) => Math.max(0, (r.placedAt!.getTime() - r.createdAt.getTime()) / DAY))
  return {
    joined: rows.filter((r) => r.createdAt >= from && r.leftReason !== 'SAME_WAIT').length,
    placed: placed.length,
    avgDays: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    left: left.length,
    reasons: [...by.entries()].map(([reason, count]) => ({ reason: (reason || null) as LeaveReason | null, count })).sort((a, b) => b.count - a.count),
    /** of the waits that ended, how many ended with a seat */
    placedPct: placed.length + left.length ? Math.round((placed.length / (placed.length + left.length)) * 100) : null,
  }
}

// ── the one-time workshop ────────────────────────────────────────────────────
export const workshopSchema = z.object({
  key: z.string().max(130),
  title: z.string().trim().min(3).max(80),
  date: realDay(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.number().int().min(30).max(300),
  maxKids: z.number().int().min(1).max(50).nullable().optional(),
  note: z.string().trim().max(300).optional(),
  /** owner 18/12: the workshop may be online (the link goes to who said «coming») */
  online: z.boolean().optional(),
  meetingUrl: z.string().trim().url().max(500).optional().nullable().or(z.literal('')),
}).refine((v) => !v.online || !!v.meetingUrl, { path: ['meetingUrl'], message: 'Write the meeting link · اكتب لينك الاجتماع' })
export interface WorkshopInput { key: string; title: string; date: string; time: string; minutes: number; maxKids?: number | null; note?: string; online?: boolean; meetingUrl?: string | null }
