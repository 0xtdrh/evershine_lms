/** S2769 «ask the engineer» — the rules, pure (tests/ask-engineer.test.ts). */
import { z } from 'zod'
import { textProblems } from '@/lib/community/rules'

export const askSettingsSchema = z.object({
  on: z.boolean(),
  /** the instructor answers within these hours */
  replyHours: z.number().int().min(1).max(168),
  /** S2797: the team that answers in recorded courses (they have no instructor). Empty = whoever is qualified for the course, then the managers */
  recordedTeam: z.array(z.string().max(40)).max(30).default([]),
  /** saved before S2797: the one person; still counted as a member */
  recordedAssigneeId: z.string().max(40).nullable().default(null),
  perDay: z.number().int().min(1).max(30),
  /** so many children asking in one lesson = the curriculum team is told */
  repeatAt: z.number().int().min(2).max(50),
})
export type AskSettings = z.infer<typeof askSettingsSchema>
export const ASK_DEFAULTS: AskSettings = { on: true, replyHours: 24, recordedTeam: [], recordedAssigneeId: null, perDay: 5, repeatAt: 3 }
export const mergeAskSettings = (raw: unknown): AskSettings => { const p = askSettingsSchema.partial().safeParse(raw ?? {}); return { ...ASK_DEFAULTS, ...(p.success ? p.data : {}) } }

export const answerTeam = (s: AskSettings) => [...new Set([...s.recordedTeam, ...(s.recordedAssigneeId ? [s.recordedAssigneeId] : [])])]
/** the one with the fewest questions waiting gets the next one; equal → the one who was given one longest ago */
export function pickAnswerer(people: string[], load: Map<string, { open: number; last: number }>): string | null {
  const of = (id: string) => load.get(id) ?? { open: 0, last: 0 }
  return [...people].sort((a, b) => of(a).open - of(b).open || of(a).last - of(b).last || a.localeCompare(b))[0] ?? null
}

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
