/**
 * Owner 5/12 (PWA step) — the FIRST WEEK of a new family, pure rules. Tests: tests/first-week.test.ts.
 *  1. WELCOME: the family of a child in their FIRST group ever hears «welcome» + the first session (once).
 *  2. ASK: the day after the first attended session «how was it?» (HAPPY / TALK / UNHAPPY) — only when the first-session
 *     guarantee is OFF for that group (the guarantee asks its own question with the money-back answer).
 *     TALK / UNHAPPY → the branch's front desk is told at once.
 *  3. SUMMARY: N days after the first session (default 7) a short summary: sessions attended of those held.
 * Settings: AppSetting `firstWeek.settings` (every step on by default).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { z } from 'zod'

export const FIRST_WEEK_ANSWERS = ['HAPPY', 'TALK', 'UNHAPPY'] as const
export type FirstWeekAnswer = (typeof FIRST_WEEK_ANSWERS)[number]
export type FirstWeekStep = 'WELCOME' | 'ASK' | 'SUMMARY'

export const firstWeekSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  welcome: z.boolean().default(true),
  ask: z.boolean().default(true),
  summary: z.boolean().default(true),
  summaryDay: z.number().int().min(3).max(14).default(7),
})
export type FirstWeekSettings = z.infer<typeof firstWeekSettingsSchema>
export const DEFAULT_FIRST_WEEK: FirstWeekSettings = firstWeekSettingsSchema.parse({})

export interface FirstWeekState { welcomedAt: Date | null; askedAt: Date | null; answeredAt: Date | null; summaryAt: Date | null }
export interface FirstWeekFacts { joinedAt: Date; firstSessionAt: Date | null; guaranteeOn: boolean }

const DAY = 86_400_000
const daysSince = (from: Date, now: Date) => (now.getTime() - from.getTime()) / DAY

/** Which steps are due now (a step is sent once; a late step past its window is skipped, never sent days late). */
export function stepsDue(st: FirstWeekState, f: FirstWeekFacts, now: Date, s: FirstWeekSettings): FirstWeekStep[] {
  if (!s.enabled) return []
  const out: FirstWeekStep[] = []
  if (s.welcome && !st.welcomedAt && daysSince(f.joinedAt, now) >= 0 && daysSince(f.joinedAt, now) <= 7) out.push('WELCOME')
  if (f.firstSessionAt) {
    const d = daysSince(f.firstSessionAt, now)
    if (s.ask && !st.askedAt && !f.guaranteeOn && d >= 0 && d <= 3) out.push('ASK')
    if (s.summary && !st.summaryAt && d >= s.summaryDay && d <= s.summaryDay + 7) out.push('SUMMARY')
  }
  return out
}

/** The family can still answer «how was it?» (asked, not answered, within 5 days). */
export function canAnswer(st: Pick<FirstWeekState, 'askedAt' | 'answeredAt'>, now: Date): boolean {
  return !!st.askedAt && !st.answeredAt && daysSince(st.askedAt, now) <= 5
}

/** The front desk is told for these answers. */
export const needsStaff = (a: FirstWeekAnswer) => a !== 'HAPPY'

/** The summary sentence (Arabic first; Latin digits). */
export function summaryText(firstName: string, attended: number, held: number): { en: string; ar: string } {
  const all = held > 0 && attended >= held
  return {
    en: `${firstName}'s first week: attended ${attended} of ${held} session(s).${all ? ' Full attendance — well done!' : ''}`,
    ar: `أول أسبوع لـ ${firstName}: حضر ${attended} من ${arCount(held, AR_NOUN.session)}.${all ? ' حضور كامل — برافو!' : ''}`,
  }
}

/** Numbers for the staff list. */
export function firstWeekReport(rows: { askedAt: Date | null; answer: string | null }[]) {
  const by = (a: string) => rows.filter((r) => r.answer === a).length
  const asked = rows.filter((r) => r.askedAt).length
  const answered = rows.filter((r) => r.answer).length
  return { families: rows.length, asked, answered, happy: by('HAPPY'), talk: by('TALK'), unhappy: by('UNHAPPY'), answerPct: asked ? Math.round((answered / asked) * 100) : 0 }
}
