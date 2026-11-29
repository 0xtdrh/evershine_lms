/**
 * S75 (owner 29/11 «فيديو تفاعلي بنفس جودة H5P، ومحمي»): questions, notes and chapters at a moment of a lesson video.
 * Kept in the VIDEO block's data as `interactive`. The correct answers NEVER reach the student's browser
 * (`stripInteractive`); each answer is sent to the server and graded there (`gradeItem`). Pure (tests/video-interactive.test.ts).
 *
 * Batch A: choose one / choose many / true-false / fill the blank / written answer; notes (text + link); chapters;
 * required, «on a wrong answer: try again / go back to a moment / go on», «no skipping past a question»,
 * points on the first try, end summary + «try again». Batch B: drag, order, picture questions, branching, reports.
 */
import { z } from 'zod'

export const ITEM_KINDS = ['QUESTION', 'NOTE', 'CHAPTER'] as const
export const QUESTION_TYPES = ['MCQ', 'MULTI', 'TF', 'FILL', 'SHORT'] as const
export const ON_WRONG = ['RETRY', 'REWIND', 'CONTINUE'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]
export type QuestionType = (typeof QUESTION_TYPES)[number]
export type OnWrong = (typeof ON_WRONG)[number]

const text = (n: number) => z.string().trim().max(n).default('')
const optionSchema = z.object({ id: z.string().min(1).max(40), textEn: text(300), textAr: text(300), correct: z.boolean().default(false) })

export const itemSchema = z.object({
  id: z.string().min(1).max(40),
  /** the moment in the video, in seconds */
  at: z.number().min(0).max(36000),
  kind: z.enum(ITEM_KINDS).default('QUESTION'),
  /** the question / the note / the chapter title */
  textEn: text(1000),
  textAr: text(1000),
  qtype: z.enum(QUESTION_TYPES).default('MCQ'),
  options: z.array(optionSchema).max(8).default([]),
  /** FILL: accepted answers (any of them is right; case, spaces and Arabic letter forms ignored) */
  accepted: z.array(z.string().trim().max(200)).max(10).default([]),
  /** TF: the right answer */
  truth: z.boolean().default(true),
  points: z.number().min(0).max(100).default(1),
  required: z.boolean().default(true),
  onWrong: z.enum(ON_WRONG).default('RETRY'),
  /** REWIND: the moment to go back to (seconds) */
  rewindTo: z.number().min(0).max(36000).nullable().default(null),
  /** shown after the answer (why it is right) */
  explainEn: text(1000),
  explainAr: text(1000),
  /** NOTE: an optional link */
  link: z.string().trim().max(1000).refine((u) => !u || u.startsWith('https://'), 'Link must start with https://').default(''),
})
export type InteractiveItem = z.infer<typeof itemSchema>

export const interactiveSchema = z.object({
  items: z.array(itemSchema).max(60).default([]),
  /** the student cannot jump past a required question he has not answered */
  noSkip: z.boolean().default(true),
  /** show the score at the end */
  showScore: z.boolean().default(true),
  /** show the right answer after a wrong one (when not trying again) */
  showAnswer: z.boolean().default(true),
})
export type InteractiveVideo = z.infer<typeof interactiveSchema>

/** Reads the setting from a block's data; null when it has no items. Bad items are dropped, items sorted by time. */
export function parseInteractive(v: unknown): InteractiveVideo | null {
  const r = interactiveSchema.safeParse(v ?? {})
  if (!r.success) {
    if (!v || typeof v !== 'object' || !Array.isArray((v as { items?: unknown }).items)) return null
    const items = ((v as { items: unknown[] }).items).flatMap((i) => { const p = itemSchema.safeParse(i); return p.success ? [p.data] : [] })
    const base = interactiveSchema.safeParse({ ...(v as object), items })
    return base.success && base.data.items.length ? { ...base.data, items: base.data.items.sort((a, b) => a.at - b.at) } : null
  }
  if (!r.data.items.length) return null
  return { ...r.data, items: [...r.data.items].sort((a, b) => a.at - b.at) }
}

/** Problems an editor must fix before saving (empty question, no right option…). */
export function checkInteractive(v: InteractiveVideo): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  v.items.forEach((i, n) => {
    const where = `#${n + 1} (${clock(i.at)})`
    if (seen.has(i.id)) out.push(`${where}: duplicate id`)
    seen.add(i.id)
    if (!i.textEn && !i.textAr) out.push(`${where}: write the text · اكتب النص`)
    if (i.kind !== 'QUESTION') return
    if (i.qtype === 'MCQ' || i.qtype === 'MULTI') {
      if (i.options.filter((o) => o.textEn || o.textAr).length < 2) out.push(`${where}: at least 2 choices · اختيارين على الأقل`)
      const right = i.options.filter((o) => o.correct).length
      if (right === 0) out.push(`${where}: mark the right choice · علّم الإجابة الصح`)
      if (i.qtype === 'MCQ' && right > 1) out.push(`${where}: one right choice only (or use «choose many») · إجابة صح واحدة بس`)
    }
    if (i.qtype === 'FILL' && !i.accepted.some(Boolean)) out.push(`${where}: write the right answer · اكتب الإجابة الصح`)
    if (i.onWrong === 'REWIND' && (i.rewindTo == null || i.rewindTo >= i.at)) out.push(`${where}: «go back to» must be before the question · «يرجع لـ» لازم قبل السؤال`)
  })
  return out
}

/** What the student's browser gets: no right answers, no accepted words, no explanations (they come with the grade). */
export function stripInteractive(v: InteractiveVideo) {
  return {
    noSkip: v.noSkip, showScore: v.showScore,
    items: v.items.map((i) => ({
      id: i.id, at: i.at, kind: i.kind, textEn: i.textEn, textAr: i.textAr, required: i.kind === 'QUESTION' && i.required,
      ...(i.kind === 'QUESTION' ? { qtype: i.qtype, points: i.qtype === 'SHORT' ? 0 : i.points, onWrong: i.onWrong, options: i.qtype === 'MCQ' || i.qtype === 'MULTI' ? i.options.filter((o) => o.textEn || o.textAr).map((o) => ({ id: o.id, textEn: o.textEn, textAr: o.textAr })) : [] } : {}),
      ...(i.kind === 'NOTE' && i.link ? { link: i.link } : {}),
    })),
  }
}
export type StudentInteractive = ReturnType<typeof stripInteractive>

/** Arabic / English answer text compared loosely: case, spaces, tashkeel, alef / yaa / taa marbuta forms. */
export function normalizeAnswer(s: string): string {
  return s.normalize('NFKC').toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[.,!?؟،;:"'«»()]/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

export type Answer = string | string[] | boolean | null | undefined
export interface Graded { correct: boolean | null; points: number; max: number; answerText: string; rightText: string }

/** Grades one answer. SHORT is never auto-graded (correct = null, max 0: the instructor reads it). */
export function gradeItem(i: InteractiveItem, answer: Answer, pick: (en: string, ar: string) => string = (en, ar) => ar || en): Graded {
  const optText = (id: string) => { const o = i.options.find((x) => x.id === id); return o ? pick(o.textEn, o.textAr) : '' }
  const right = i.options.filter((o) => o.correct).map((o) => o.id)
  switch (i.qtype) {
    case 'MCQ': {
      const a = typeof answer === 'string' ? answer : ''
      const ok = right.includes(a)
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: optText(a), rightText: right.map(optText).join(' / ') }
    }
    case 'MULTI': {
      const a = Array.isArray(answer) ? [...new Set(answer.map(String))] : []
      const ok = a.length === right.length && a.every((x) => right.includes(x))
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: a.map(optText).join('، '), rightText: right.map(optText).join('، ') }
    }
    case 'TF': {
      const a = typeof answer === 'boolean' ? answer : answer === 'true' ? true : answer === 'false' ? false : null
      const ok = a === i.truth
      const tf = (b: boolean | null) => (b == null ? '' : b ? pick('True', 'صح') : pick('False', 'غلط'))
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: tf(a), rightText: tf(i.truth) }
    }
    case 'FILL': {
      const a = typeof answer === 'string' ? answer.slice(0, 200) : ''
      const ok = !!a.trim() && i.accepted.some((x) => x && normalizeAnswer(x) === normalizeAnswer(a))
      return { correct: ok, points: ok ? i.points : 0, max: i.points, answerText: a, rightText: i.accepted[0] ?? '' }
    }
    case 'SHORT':
    default: {
      const a = typeof answer === 'string' ? answer.slice(0, 2000) : ''
      return { correct: null, points: 0, max: 0, answerText: a, rightText: '' }
    }
  }
}

/** Is the answer an actual answer (not empty)? */
export function hasAnswer(i: InteractiveItem, a: Answer): boolean {
  if (i.qtype === 'TF') return typeof a === 'boolean' || a === 'true' || a === 'false'
  if (i.qtype === 'MULTI') return Array.isArray(a) && a.length > 0
  return typeof a === 'string' && a.trim().length > 0
}

export interface StoredAnswer { itemId: string; correct: boolean | null; firstCorrect: boolean; points: number; maxPoints: number; tries: number }

/**
 * The video's score: points of the questions right on the FIRST try (a retry is for learning), out of the auto-graded
 * questions. Done = every required question answered (a wrong answer with «try again» counts only once it is right).
 */
export function summarize(v: InteractiveVideo, answers: StoredAnswer[]) {
  const qs = v.items.filter((i) => i.kind === 'QUESTION')
  const by = new Map(answers.map((a) => [a.itemId, a]))
  const max = qs.filter((q) => q.qtype !== 'SHORT').reduce((s, q) => s + q.points, 0)
  const score = qs.reduce((s, q) => { const a = by.get(q.id); return s + (a?.firstCorrect && q.qtype !== 'SHORT' ? q.points : 0) }, 0)
  // «try again» and «go back» ask again until it is right; «go on» is settled by any answer
  const settled = (q: InteractiveItem) => { const a = by.get(q.id); if (!a) return false; return q.qtype === 'SHORT' || q.onWrong === 'CONTINUE' || a.correct === true }
  const required = qs.filter((q) => q.required)
  return {
    score, max,
    percent: max ? Math.round((score / max) * 1000) / 10 : null,
    answered: qs.filter((q) => by.has(q.id)).length,
    questions: qs.length,
    rightFirst: qs.filter((q) => by.get(q.id)?.firstCorrect).length,
    completed: required.every(settled),
    settledIds: qs.filter(settled).map((q) => q.id),
  }
}

/** The required question a jump to `to` would skip (the first unsettled one before it), or null. */
export function blockedJump(items: { id?: string; at?: number; required?: boolean; kind?: string }[], settled: Set<string>, to: number): { id: string; at: number } | null {
  for (const i of items) {
    if ((i.at ?? 0) >= to) break
    if (i.kind === 'QUESTION' && i.required && !settled.has(i.id ?? '')) return { id: i.id ?? '', at: i.at ?? 0 }
  }
  return null
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
/** «1:30» / «90» / «1:02:03» → seconds (null when not a time) */
export function parseClock(s: string): number | null {
  const t = s.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null
  return t.split(':').reduce((acc, p) => acc * 60 + Number(p), 0)
}
