/**
 * S142 «Support» (owner 2/12) — pure rules on top of the complaints system (lib/complaints):
 *  - request TYPES: TECH, MONEY, ADMIN (service requests) + SUGGESTION, COMPLAINT, PRAISE (the old three)
 *  - each type: on / off, its own reply time, and its responsible person(s) (owner: «everything goes to the secretary
 *    and a responsible person with her»)
 *  - who is told about a new request: the secretaries of the place (everyone who handles requests if the place has none)
 *    + the type's responsible people (the branch managers when none is chosen)
 *  - the help page: finding the answers that match what someone is writing (Arabic or English)
 *  - report numbers: first reply time, solved from the first time
 * Tests: tests/support-rules.test.ts.
 */

export const SUPPORT_KINDS = ['TECH', 'MONEY', 'ADMIN', 'SUGGESTION', 'COMPLAINT', 'PRAISE'] as const
export type SupportKind = (typeof SUPPORT_KINDS)[number]
/** Types with a reply deadline — late ones go up to the responsible people. */
export const DEADLINE_KINDS: readonly SupportKind[] = ['TECH', 'MONEY', 'ADMIN', 'COMPLAINT']
export const hasDeadline = (kind: string) => (DEADLINE_KINDS as readonly string[]).includes(kind)

/** REGISTER (د6 S435): the answers shown beside the registration steps (built-in keys REG<step>_… = that step; others = every step). */
export const HELP_CATEGORIES = ['ACCOUNT', 'PAYMENT', 'ATTENDANCE', 'LESSONS', 'SCHEDULE', 'TECH', 'REGISTER', 'OTHER'] as const
export type HelpCategory = (typeof HELP_CATEGORIES)[number]
export const HELP_AUDIENCES = ['ALL', 'PARENT', 'STUDENT', 'PARTNER'] as const // S1130: PARTNER = school / partner portal staff
export type HelpAudience = (typeof HELP_AUDIENCES)[number]

export interface TypeSetting { on: boolean; replyHours: number; supervisorIds: string[] }
export interface SupportSettings {
  types: Record<SupportKind, TypeSetting>
  /** owner 2/12: the student himself may send every type */
  studentsCanSend: boolean
  /** show matching help answers while someone writes a request */
  suggestAnswers: boolean
}

export function defaultSupportSettings(complaintReplyHours = 24): SupportSettings {
  const t = (replyHours: number): TypeSetting => ({ on: true, replyHours, supervisorIds: [] })
  return {
    types: { TECH: t(24), MONEY: t(24), ADMIN: t(24), SUGGESTION: t(72), COMPLAINT: t(complaintReplyHours), PRAISE: t(72) },
    studentsCanSend: true,
    suggestAnswers: true,
  }
}

const clampHours = (n: unknown, d: number) => { const v = Math.round(Number(n)); return Number.isFinite(v) && v >= 1 ? Math.min(v, 720) : d }

/** Saved settings on top of the defaults (unknown keys dropped, hours kept in 1–720, ids de-duplicated). */
export function mergeSupportSettings(raw: unknown, complaintReplyHours = 24): SupportSettings {
  const base = defaultSupportSettings(complaintReplyHours)
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<SupportSettings> & { types?: Partial<Record<string, Partial<TypeSetting>>> }
  const types = { ...base.types }
  for (const k of SUPPORT_KINDS) {
    const x = r.types?.[k]
    if (!x) continue
    types[k] = {
      on: k === 'COMPLAINT' ? true : x.on !== false, // a complaint can never be switched off
      replyHours: clampHours(x.replyHours, base.types[k].replyHours),
      supervisorIds: [...new Set((Array.isArray(x.supervisorIds) ? x.supervisorIds : []).filter((s): s is string => typeof s === 'string' && s.length > 0))].slice(0, 10),
    }
  }
  return {
    types,
    studentsCanSend: r.studentsCanSend !== false,
    suggestAnswers: r.suggestAnswers !== false,
  }
}

/** The types this person may send now. */
export function kindsFor(role: string, s: SupportSettings): SupportKind[] {
  if (role === 'PARTNER') return [] // S1130: a partner asks through the portal's «requests», not support tickets
  if (role === 'STUDENT' && !s.studentsCanSend) return []
  return SUPPORT_KINDS.filter((k) => s.types[k].on)
}

/** Who is told about a new request: the place's secretaries (else every handler) + the type's responsible people
 *  (else the branch managers). Never the person who recorded it. */
export function whoToTell(input: { handlers: { id: string; role: string }[]; supervisorIds: string[]; managerIds: string[]; exclude?: string | null }): string[] {
  const secretaries = input.handlers.filter((h) => h.role === 'SECRETARY').map((h) => h.id)
  const first = secretaries.length ? secretaries : input.handlers.map((h) => h.id)
  const above = input.supervisorIds.length ? input.supervisorIds : input.managerIds
  return [...new Set([...first, ...above])].filter((id) => id !== input.exclude)
}

/** Late request → the type's responsible people + the branch managers. */
export const whoToEscalate = (supervisorIds: string[], managerIds: string[]) => [...new Set([...supervisorIds, ...managerIds])]

// ── the help page: matching answers ──

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const STOP = new Set(['في', 'من', 'على', 'عن', 'الى', 'الي', 'ان', 'انا', 'هو', 'هي', 'مش', 'ده', 'دي', 'اللي', 'و', 'يا', 'لو', 'ازاي', 'ايه', 'the', 'and', 'for', 'how', 'what', 'can', 'not', 'my', 'is', 'to', 'a', 'of', 'in', 'it', 'do', 'i'])

/** Lower case, no Arabic marks, one form of alef / ya / ta marbuta, Latin digits, no punctuation. */
export function normalize(s: string): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Words of a text (Arabic «ال» taken off), without the small common words. */
export function words(s: string): string[] {
  return normalize(s).split(' ').map((w) => (w.startsWith('ال') && w.length > 4 ? w.slice(2) : w)).filter((w) => w.length >= 2 && !STOP.has(w))
}

export const audienceFits = (audience: string, role: string) =>
  // S1130: a partner's staff see only the partner answers (the family ones would mislead them); families never see those
  role === 'PARTNER' ? audience === 'PARTNER'
    : audience === 'PARTNER' ? !['STUDENT', 'PARENT', 'GUARDIAN'].includes(role)
      : audience === 'ALL' || !['STUDENT', 'PARENT', 'GUARDIAN'].includes(role) || (audience === 'PARENT' ? role !== 'STUDENT' : role === 'STUDENT')

export interface MatchArticle { id: string; questionEn: string; questionAr: string; keywords: string | null; audience: string }

/** Answers that match what someone is writing: a keyword found = 3 points, each word shared with the question = 1.
 *  At least 3 points, best first. */
export function matchArticles<T extends MatchArticle>(text: string, articles: T[], opts: { role: string; limit?: number }): T[] {
  const t = normalize(text)
  if (t.length < 3) return []
  const tw = new Set(words(text))
  const scored = articles
    .filter((a) => audienceFits(a.audience, opts.role))
    .map((a) => {
      let score = 0
      for (const k of (a.keywords ?? '').split(/[,،\n]/).map((x) => normalize(x)).filter((x) => x.length >= 2)) {
        if (` ${t} `.includes(` ${k} `) || ` ${t} `.includes(` ال${k} `) || (k.length >= 4 && t.includes(k))) score += 3
      }
      for (const w of new Set([...words(a.questionEn), ...words(a.questionAr)])) if (w.length >= 3 && tw.has(w)) score += 1
      return { a, score }
    })
    .filter((x) => x.score >= 3)
    .sort((x, y) => y.score - x.score)
  return scored.slice(0, opts.limit ?? 3).map((x) => x.a)
}

/** Searching the help page: every word typed must appear in the question, answer or keywords. */
export function searchArticles<T extends MatchArticle & { answerEn: string; answerAr: string }>(q: string, articles: T[]): T[] {
  const qw = words(q)
  if (!qw.length) return articles
  return articles.filter((a) => {
    const hay = normalize(`${a.questionEn} ${a.questionAr} ${a.answerEn} ${a.answerAr} ${a.keywords ?? ''}`)
    return qw.every((w) => hay.includes(w))
  })
}

// ── report ──

export interface StatRow { kind: string; createdAt: Date; firstReplyAt: Date | null; satisfied: boolean | null; reopenCount: number }

/** Average hours to the first reply, and «solved from the first time» = said «solved» without ever saying «not solved». */
export function supportStats(rows: StatRow[]) {
  const replied = rows.filter((r) => r.firstReplyAt)
  const hours = replied.map((r) => Math.max(0, (r.firstReplyAt!.getTime() - r.createdAt.getTime()) / 3_600_000))
  const answered = rows.filter((r) => r.satisfied !== null)
  const byKind: Record<string, number> = {}
  for (const r of rows) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1
  return {
    total: rows.length,
    byKind,
    avgFirstReplyHours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : null,
    solvedFirstTimePct: answered.length ? Math.round((answered.filter((r) => r.satisfied && r.reopenCount === 0).length / answered.length) * 100) : null,
    reopened: rows.filter((r) => r.reopenCount > 0).length,
  }
}
