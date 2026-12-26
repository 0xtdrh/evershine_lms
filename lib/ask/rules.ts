/** S2769 «ask the engineer» — the rules, pure (tests/ask-engineer.test.ts). */
import { z } from 'zod'
import { textProblems } from '@/lib/community/rules'

export const askSettingsSchema = z.object({
  on: z.boolean(),
  /** the instructor answers within these hours */
  replyHours: z.number().int().min(1).max(168),
  /** who answers in a recorded course (it has no instructor); null = the managers */
  recordedAssigneeId: z.string().max(40).nullable(),
  perDay: z.number().int().min(1).max(30),
  /** so many children asking in one lesson = the curriculum team is told */
  repeatAt: z.number().int().min(2).max(50),
})
export type AskSettings = z.infer<typeof askSettingsSchema>
export const ASK_DEFAULTS: AskSettings = { on: true, replyHours: 24, recordedAssigneeId: null, perDay: 5, repeatAt: 3 }
export const mergeAskSettings = (raw: unknown): AskSettings => { const p = askSettingsSchema.partial().safeParse(raw ?? {}); return { ...ASK_DEFAULTS, ...(p.success ? p.data : {}) } }

/** a child writes about the lesson only: no phone, no account, no link */
export function askProblem(text: string): 'SHORT' | 'CONTACT' | null {
  if (text.trim().length < 5) return 'SHORT'
  return textProblems(text).length ? 'CONTACT' : null
}
/** the wording other children read: never a name or a contact */
export function fixedProblem(body: string, answer: string, names: string[]): 'SHORT' | 'CONTACT' | 'NAME' | null {
  if (body.trim().length < 5 || answer.trim().length < 2) return 'SHORT'
  if (textProblems(body).length) return 'CONTACT'
  return names.some((n) => n.trim().length > 2 && ` ${body} `.includes(` ${n.trim()} `)) ? 'NAME' : null
}
/** told once, exactly when the count reaches the line */
export const repeatedNow = (children: number, repeatAt: number) => children === repeatAt
export const late = (q: { status: string; dueAt: Date }, now: Date) => q.status === 'OPEN' && q.dueAt < now
export function replyNumbers(rows: { status: string; createdAt: Date; answeredAt: Date | null; dueAt: Date; helped: boolean | null }[], now: Date) {
  const done = rows.filter((r) => r.answeredAt), hours = done.map((r) => (r.answeredAt!.getTime() - r.createdAt.getTime()) / 3_600_000)
  const said = done.filter((r) => r.helped != null)
  return {
    asked: rows.length, open: rows.filter((r) => r.status === 'OPEN').length, late: rows.filter((r) => late(r, now)).length,
    hours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : null,
    inTime: done.length ? Math.round((done.filter((r) => r.answeredAt! <= r.dueAt).length / done.length) * 100) : null,
    helped: said.length ? Math.round((said.filter((r) => r.helped).length / said.length) * 100) : null,
  }
}
