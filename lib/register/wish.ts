/**
 * Registration د4 S425 «when suits you?» (owner 5/12 + 6/12): a family whose child has no group with a seat tells us the
 * days + time of day that suit them. Pure rules (tests: tests/register-wish.test.ts); engine: lib/register/wish-engine.ts.
 */
import { z } from 'zod'

export const BANDS = ['MORNING', 'AFTERNOON', 'EVENING'] as const
export type Band = (typeof BANDS)[number]
export const BAND_TEXT: Record<Band, { en: string; ar: string }> = {
  MORNING: { en: 'Morning (before 12)', ar: 'صبح (قبل 12)' },
  AFTERNOON: { en: 'Afternoon (12–5)', ar: 'بعد الضهر (12–5)' },
  EVENING: { en: 'Evening (after 5)', ar: 'بالليل (بعد 5)' },
}

/** The time of day of «HH:MM» (Cairo time as stored in the group's slots). */
export function bandOf(time: string): Band | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? '').trim())
  if (!m) return null
  const h = Number(m[1])
  if (h > 23) return null
  return h < 12 ? 'MORNING' : h < 17 ? 'AFTERNOON' : 'EVENING'
}

export const wishSchema = z.object({
  person: z.string().min(3).max(60),
  slug: z.string().min(1).max(120),
  campusId: z.string().max(40).nullish(),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  band: z.enum(BANDS),
})
export type WishInput = z.infer<typeof wishSchema>

/** A group suits a wish: same level, the wished branch (none = any), a session on one of the days at the wished time, a seat. */
export function wishMatches(
  w: { levelId: string; campusId: string | null; days: number[]; band: Band },
  g: { levelId: string | null; campusId: string; slots: { dayOfWeek: number; time: string }[]; hasSeat: boolean },
): boolean {
  if (!g.hasSeat || g.levelId !== w.levelId) return false
  if (w.campusId && w.campusId !== g.campusId) return false
  return g.slots.some((s) => w.days.includes(s.dayOfWeek) && bandOf(s.time) === w.band)
}

/** Staff view: open wishes grouped by level + day + time — «5 children want Level 1 on Saturday evening» = a new group idea. */
export function groupWishes<T extends { levelId: string; days: number[]; band: Band }>(wishes: T[]): { levelId: string; day: number; band: Band; count: number }[] {
  const map = new Map<string, { levelId: string; day: number; band: Band; count: number }>()
  for (const w of wishes) for (const d of new Set(w.days)) {
    const k = `${w.levelId}|${d}|${w.band}`
    const row = map.get(k) ?? { levelId: w.levelId, day: d, band: w.band, count: 0 }
    row.count++
    map.set(k, row)
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.day - b.day)
}
