/**
 * S2764 (owner 25/12): three speeds for a family — NOW (the child did not come, a session cancelled, money, pick-up, an incident,
 * anything that waits for an answer), the WEEK message (everything that is only nice to know) and the month report.
 * A «week» event is still written in the bell at once; it only does not ring the phone or WhatsApp of the parent. Pure.
 */
import { z } from 'zod'

/** What may wait for Friday. Everything else is always now, so nothing urgent can be put to sleep by mistake. */
export const MAY_GATHER = [
  'ASSIGNMENT_NEW', 'ASSIGNMENT_GRADED', 'SESSION_REPORT', 'SESSION_MARKS', 'SESSION_PHOTOS', 'LESSON_OPENED', 'PASSPORT_STAMP', 'PROFILE_UPDATE', 'PERFECT_ATTENDANCE',
  'NOVA_RANK', 'NOVA_BADGE', 'NOVA_CHALLENGE', 'COMMUNITY_UPDATE', 'BUILD_PHOTO_REVIEWED', 'OPEN_COURSE', 'DAILY_REMIND', 'DAILY_MONTH',
] as const
export type GatherKey = (typeof MAY_GATHER)[number]
export const GATHER_DEFAULT: GatherKey[] = MAY_GATHER.filter((k) => k !== 'DAILY_REMIND' && k !== 'DAILY_MONTH' && k !== 'SESSION_REPORT')
export const rhythmSchema = z.object({ on: z.boolean(), week: z.array(z.enum(MAY_GATHER)).max(MAY_GATHER.length) })
export type Rhythm = z.infer<typeof rhythmSchema>
export const RHYTHM_DEFAULT: Rhythm = { on: true, week: GATHER_DEFAULT }
export const cleanRhythm = (v: unknown): Rhythm => { const r = rhythmSchema.safeParse(v); return r.success ? { on: r.data.on, week: [...new Set(r.data.week)] } : RHYTHM_DEFAULT }
export const waits = (r: Rhythm, key: string, role: string | undefined) => r.on && (role === 'PARENT' || role === 'GUARDIAN') && (r.week as string[]).includes(key)

/** «+ 5 other things» at the end of the week message. */
export function moreLine(n: number): { en: string; ar: string } | null {
  return n ? { en: `+ ${n} more on the page.`, ar: n === 1 ? 'وكمان حاجة في الصفحة.' : n === 2 ? 'وكمان حاجتين في الصفحة.' : `وكمان ${n} ${n < 11 ? 'حاجات' : 'حاجة'} في الصفحة.` } : null
}
