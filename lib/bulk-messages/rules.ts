/**
 * Batch B (owner 5/12) — one message to a list of families (pure rules; server: ./engine.ts).
 * Lists: a group, a branch, late invoices, absent today, the waiting list. At most 300 families at a time; staff see the
 * names first (preview) and only then send. Branch manager / secretary = their own places only (the engine filters).
 * Each family gets the message in the app (event BULK_MESSAGE → WhatsApp too once the API is connected) and a wa.me link
 * for sending by hand now; every family sent to gets a contact-log line.
 */
import { z } from 'zod'

/** CHOSEN (S347, fix batch 22/12): the students ticked on the students list («do it for all») */
export const LIST_KINDS = ['GROUP', 'BRANCH', 'LATE_INVOICES', 'ABSENT_TODAY', 'WAITING_LIST', 'CHOSEN'] as const
export type ListKind = (typeof LIST_KINDS)[number]
export const MAX_FAMILIES = 300
export const MAX_TEXT = 1000

export const listSchema = z.object({
  kind: z.enum(LIST_KINDS),
  groupId: z.string().optional(),
  campusId: z.string().optional(),
  /** CHOSEN: comma-separated student ids (≤ 300) */
  ids: z.string().max(12_000).optional(),
})
export const sendSchema = listSchema.extend({
  text: z.string().trim().min(5).max(MAX_TEXT),
  /** the families the person saw in the preview and kept ticked */
  studentIds: z.array(z.string()).min(1).max(MAX_FAMILIES),
})

/**
 * Placeholders (the same names as the message templates, 6-2): {parent}, {child}, {group} (group list / absent today),
 * {amount} (late invoices), {staff} (who sends). Missing values become «».
 * S946 (owner 15/12): {عنده} / {has} follows the child: «عنده» (boy) · «عندها» (girl) · «عندهم» (two children in one message).
 */
export const PLACEHOLDERS = ['{parent}', '{child}', '{group}', '{amount}', '{staff}', '{has}', '{عنده}'] as const
type Fill = { parent?: string | null; child?: string | null; group?: string | null; amount?: string | null; staff?: string | null; girl?: boolean | null; several?: boolean | null }
export function fillText(text: string, v: Fill): string {
  return text
    .replace(/\{(has|عنده)\}/g, () => (v.several ? 'عندهم' : v.girl ? 'عندها' : 'عنده'))
    .replace(/\{(parent|child|group|amount|staff)\}/g, (_, k: 'parent' | 'child' | 'group' | 'amount' | 'staff') => (v[k] ?? '').trim())
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/** Things the message must not carry (owner security rule: never a password or a password link). */
export function textProblems(text: string): string[] {
  const out: string[] = []
  if (/password|كلمة\s*(ال)?سر|باسورد|باسوورد/i.test(text)) out.push('NO_PASSWORD')
  if (/\/account\/setup\/|\/reset-password/i.test(text)) out.push('NO_PASSWORD_LINK')
  const unknown = (text.match(/\{[a-z\u0600-\u06FF]+\}/gi) ?? []).filter((p) => !(PLACEHOLDERS as readonly string[]).includes(p))
  if (unknown.length) out.push('UNKNOWN_PLACEHOLDER')
  return out
}

export interface Row { studentId: string; child: string; girl?: boolean; several?: boolean; guardianId: string | null; parent: string | null; phone: string | null; group?: string | null; amount?: string | null }

/** One row per child; a family with two children in the list gets ONE message (the first child), the others are folded in. */
export function oneRowPerFamily(rows: Row[]): Row[] {
  const seen = new Map<string, Row>()
  const names = new Map<string, string[]>()
  for (const r of rows) {
    const key = r.guardianId ?? r.phone ?? `s:${r.studentId}`
    const had = seen.get(key)
    if (!had) { seen.set(key, { ...r }); names.set(key, [r.child]) }
    else {
      // FB11 (22/12): Arabic writes «و» joined to the next name — «آدم وليلى», not «آدم و ليلى»
      const list = names.get(key)!
      if (!list.includes(r.child)) { list.push(r.child); had.child = list.join(' و'); had.several = true }
      // one message = the whole amount of the family (final test 14/12: it said the first invoice only)
      if (r.amount && had.amount) had.amount = `${Math.round((Number(had.amount) + Number(r.amount)) * 100) / 100}`
    }
  }
  return [...seen.values()]
}

/** The line a bulk message leaves in the contact log: the same family + the same line = it already got this message. */
export const bulkLine = (kind: string, msg: string) => `Bulk message (${kind}) · رسالة جماعية: ${msg}`
/** Written instead when the message did not arrive (no account, messages switched off): the family is tried again. */
export const unreachedLine = (line: string) => `${line} · ما وصلتش في التطبيق (not delivered in the app)`
/** S2516: sent again within this time = the first press was cut in the middle, not a second message */
export const BULK_AGAIN_MINUTES = 60
/** The families that did not get this very message yet (an «unreached» line does not count). */
export const notYetTold = <T extends { studentId: string; line: string }>(rows: T[], told: { studentId: string; summary: string }[]) => {
  const has = new Set(told.map((t) => `${t.studentId}|${t.summary}`))
  return rows.filter((r) => !has.has(`${r.studentId}|${r.line}`))
}

/** The list the person picked must stay the list sent: only ids that were in the preview are kept. */
export function keepPicked(rows: Row[], picked: string[]): Row[] {
  const want = new Set(picked)
  return rows.filter((r) => want.has(r.studentId)).slice(0, MAX_FAMILIES)
}
