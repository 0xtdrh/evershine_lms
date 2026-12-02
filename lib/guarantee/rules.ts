/**
 * Item 6 batch 6-7-ب (owner 1/12): the first-session guarantee — pure rules.
 *  - After the child's FIRST session the family answers one question with 3 answers:
 *    HAPPY («happy, we continue») · CHANGE («happy but we need a change»: time / group / level — a change request, not a refund)
 *    · UNHAPPY («not happy») → the money comes back (wallet or cash) and the child leaves the group.
 *  - On / off for the company, a branch, a course or a group (the most specific wins: group > course > branch > company).
 *  - «Decided by staff»: the family asks, a staff member approves the refund.
 *  - Once per child, within N hours of the first session (default 48).
 * Tests: tests/guarantee-rules.test.ts.
 */
import { z } from 'zod'

export const ANSWERS = ['HAPPY', 'CHANGE', 'UNHAPPY'] as const
export type GuaranteeAnswer = (typeof ANSWERS)[number]
export const CHANGE_WISHES = ['TIME', 'GROUP', 'LEVEL', 'OTHER'] as const

export const scopeRuleSchema = z.object({ scope: z.enum(['CAMPUS', 'COURSE', 'GROUP']), id: z.string().min(1).max(40), enabled: z.boolean() })
export const guaranteeSettingsSchema = z.object({
  /** company-wide switch — OFF until the owner turns it on (money goes back) */
  enabled: z.boolean().default(false),
  /** the family asks, staff approve the refund */
  staffDecides: z.boolean().default(true),
  windowHours: z.number().int().min(1).max(720).default(48),
  /** where the money goes: the family chooses, or always the wallet / cash */
  refundTo: z.enum(['CHOICE', 'WALLET', 'CASH']).default('CHOICE'),
  rules: z.array(scopeRuleSchema).max(200).default([]),
})
export type GuaranteeSettings = z.infer<typeof guaranteeSettingsSchema>
export const DEFAULT_GUARANTEE: GuaranteeSettings = guaranteeSettingsSchema.parse({})

/** Is the guarantee on for this group? The most specific rule wins: group > course > branch > company. */
export function guaranteeOn(s: GuaranteeSettings, ctx: { groupId: string; courseId: string | null; campusId: string | null }): boolean {
  const find = (scope: 'GROUP' | 'COURSE' | 'CAMPUS', id: string | null) => (id ? s.rules.find((r) => r.scope === scope && r.id === id) : undefined)
  const r = find('GROUP', ctx.groupId) ?? find('COURSE', ctx.courseId) ?? find('CAMPUS', ctx.campusId)
  return r ? r.enabled : s.enabled
}

/** Still time to answer? (from the first session's day, Cairo, through `windowHours`) */
export function inWindow(firstSessionAt: Date, now: Date, hours: number): boolean {
  const t = now.getTime() - firstSessionAt.getTime()
  return t >= 0 && t <= hours * 3_600_000
}

/** What happens to an answer: HAPPY / CHANGE are done at once; UNHAPPY waits for staff or refunds at once. */
export function flowFor(answer: GuaranteeAnswer, s: GuaranteeSettings): 'DONE' | 'CHANGE_REQUEST' | 'PENDING' | 'REFUND' {
  if (answer === 'HAPPY') return 'DONE'
  if (answer === 'CHANGE') return 'CHANGE_REQUEST'
  return s.staffDecides ? 'PENDING' : 'REFUND'
}

/** Where the refund goes. */
export function refundMethod(s: GuaranteeSettings, familyChoice: 'WALLET' | 'CASH' | null | undefined): 'WALLET' | 'CASH' {
  if (s.refundTo !== 'CHOICE') return s.refundTo
  return familyChoice === 'CASH' ? 'CASH' : 'WALLET'
}

/** The report: how many answered what, and the share of «not happy». */
export function guaranteeReport(rows: { answer: string; status: string }[]) {
  const by = (a: string) => rows.filter((r) => r.answer === a).length
  const total = rows.length
  return { total, happy: by('HAPPY'), change: by('CHANGE'), unhappy: by('UNHAPPY'), refunded: rows.filter((r) => r.status === 'REFUNDED').length, unhappyPct: total ? Math.round((by('UNHAPPY') / total) * 100) : 0 }
}
