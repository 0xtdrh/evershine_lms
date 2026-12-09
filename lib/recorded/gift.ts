/**
 * Item 6 batch 6-7-أ (owner 1/12): the gift course for NEW families — pure rules on top of 9-ب («the open recorded course»).
 *  S72: also for families with an account who have not booked yet (the child becomes a student when it opens the gift).
 *  S87: website visitors leave the parent's name + mobile + the child → a family account + a CRM file (staff send the link).
 *  S88: limited seats for new families («first 100») + the countdown to `openUntil`.
 *  S85: finishing it gives a one-time discount code for the paid course (N % for 7 days, from the course settings).
 *  S89: a placement test link at the end (6-6). S86: «invite a friend» = the family's referral link.
 * Tests: tests/gift-rules.test.ts.
 */
import { cairoNextMidnight } from '../dates/cairo'

export type GiftCourse = {
  openToAll: boolean; isActive: boolean; giftForProspects: boolean
  oneTimePrice: number | null; subscriptionPrice: number | null
  openMinAge: number | null; openMaxAge: number | null; openFrom: Date | string | null; openUntil: Date | string | null
  giftSeats: number | null
}

export type GiftProblem = 'OFF' | 'NOT_FREE' | 'NOT_YET' | 'ENDED' | 'AGE' | 'FULL' | 'LEARNING'
export const GIFT_PROBLEM_TEXT: Record<GiftProblem, { en: string; ar: string }> = {
  OFF: { en: 'This gift is not open now', ar: 'الهدية دي مش متاحة دلوقتي' },
  NOT_FREE: { en: 'This course is not free', ar: 'الكورس ده مش مجاني' },
  NOT_YET: { en: 'This gift has not started yet', ar: 'الهدية دي لسه مابدأتش' },
  ENDED: { en: 'This gift has ended', ar: 'الهدية دي خلصت' },
  AGE: { en: 'This gift is not for this age', ar: 'الهدية دي مش للسن ده' },
  FULL: { en: 'All the gift seats were taken', ar: 'أماكن الهدية خلصت' },
  LEARNING: { en: 'The gift is for children who are not learning with us yet', ar: 'الهدية للأطفال اللي لسه مش بيتعلموا معانا' },
}

/** Can a NEW family's child (no paid booking yet) take this gift now? */
export function giftProblem(c: GiftCourse, age: number | null, seatsUsed: number, now: Date = new Date()): GiftProblem | null {
  if (!c.openToAll || !c.isActive || !c.giftForProspects) return 'OFF'
  if (!(c.oneTimePrice === 0 && (c.subscriptionPrice == null || c.subscriptionPrice === 0))) return 'NOT_FREE'
  if (c.openFrom && new Date(c.openFrom) > now) return 'NOT_YET'
  if (c.openUntil && new Date(c.openUntil).getTime() + 86_400_000 <= now.getTime()) return 'ENDED'
  if ((c.openMinAge != null && (age == null || age < c.openMinAge)) || (c.openMaxAge != null && (age == null || age > c.openMaxAge))) return 'AGE'
  if (c.giftSeats != null && seatsUsed >= c.giftSeats) return 'FULL'
  return null
}

/** Seats left (null = no limit). */
export const seatsLeft = (c: { giftSeats: number | null }, used: number) => (c.giftSeats == null ? null : Math.max(0, c.giftSeats - used))

/** When the gift closes (end of `openUntil`'s day), for the countdown; null = no end. */
export function giftEndsAt(openUntil: Date | string | null): string | null {
  if (!openUntil) return null
  const d = new Date(openUntil)
  return cairoNextMidnight(d.toISOString().slice(0, 10)).toISOString() // midnight Cairo (summer time included)
}

/** The reward code after finishing: percent clamped 1–100, valid N days (YYYY-MM-DD, Cairo day). */
export function rewardFor(percent: number | null, days: number | null, today: string): { percent: number; expiresAt: string } | null {
  if (!percent || percent <= 0) return null
  const p = Math.min(100, Math.round(percent))
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + Math.max(1, Math.min(60, days ?? 7)))
  return { percent: p, expiresAt: d.toISOString().slice(0, 10) }
}
