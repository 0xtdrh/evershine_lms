/**
 * LMS L4 — quizzes & exams: pure rules (no DB; tests in tests/quizzes-rules.test.ts).
 *
 * Question types (all graded on the server except WRITE_CODE):
 *  SINGLE / MULTI / TRUE_FALSE / NUMBER / SHORT       — as in homework (lib/assignments/rules.ts)
 *  PICTURE      one picture choice (options with images, young children)
 *  ORDER        put items in order                   PARSONS   put code lines in order
 *  MATCH        match left ↔ right (partial credit)   MATCH_CODE  code ↔ output
 *  CODE_OUTPUT  what does this code print?            CODE_VALUE  value of a variable at the end
 *  FIND_BUG     which line has the mistake?           FILL_BLANK  fill the ___ in the code (partial credit)
 *  CHOOSE_CODE  which code does the task?             ERROR_MEANING  what does this error message mean?
 *  WRITE_CODE   write code; tests run in the browser, the instructor confirms
 * Correct answers never reach the browser before the attempt is submitted (stripQuestion).
 */

import { z } from 'zod'
import { gradeQuestion as gradeBasic, gradeCodeOutputs, normalizeText, type Question as BasicQuestion } from '@/lib/assignments/rules'
import { fillVals, formulaValues, gradeItem, itemSchema } from '@/lib/videos/interactive'
import { arenaSchema } from '@/lib/robot/arena'

export const QUIZ_QUESTION_TYPES = [
  'SINGLE', 'MULTI', 'TRUE_FALSE', 'NUMBER', 'SHORT', 'PICTURE', 'ORDER', 'PARSONS', 'MATCH', 'MATCH_CODE',
  'CODE_OUTPUT', 'CODE_VALUE', 'FIND_BUG', 'FILL_BLANK', 'CHOOSE_CODE', 'ERROR_MEANING', 'WRITE_CODE',
  // S104 / S106 / S107 (owner 30/11): the general engines of the interactive video, in the quiz too
  'FORMULA', 'HOTSPOT', 'ROBOT', 'HTML',
] as const
/** the types graded by the shared engines (lib/videos/interactive.ts gradeItem) */
export const ENGINE_TYPES: QuizQuestionType[] = ['FORMULA', 'HOTSPOT', 'ROBOT', 'HTML']
export type QuizQuestionType = (typeof QUIZ_QUESTION_TYPES)[number]
export const CODE_TYPES: QuizQuestionType[] = ['PARSONS', 'MATCH_CODE', 'CODE_OUTPUT', 'CODE_VALUE', 'FIND_BUG', 'FILL_BLANK', 'CHOOSE_CODE', 'ERROR_MEANING', 'WRITE_CODE']

const media = z.object({ publicId: z.string().min(1).max(300), resourceType: z.enum(['image', 'video', 'raw']), format: z.string().max(10).optional() })
const option = z.object({ id: z.string().min(1).max(40), textEn: z.string().max(2000).default(''), textAr: z.string().max(2000).default(''), code: z.string().max(5000).optional(), media: media.optional() })

export const quizQuestionSchema = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(QUIZ_QUESTION_TYPES),
  textEn: z.string().max(4000).default(''),
  textAr: z.string().max(4000).default(''),
  points: z.number().min(0).max(100).default(1),
  media: media.optional(),
  /** code shown with the question (CODE_OUTPUT, CODE_VALUE, FIND_BUG, FILL_BLANK with "___", ERROR_MEANING) */
  code: z.string().max(10000).optional(),
  language: z.enum(['python', 'javascript', 'arduino', 'text']).default('python'),
  options: z.array(option).max(10).default([]),
  /** option ids / accepted texts / [number] / [line number] / per-blank accepted answers joined by "|" */
  correct: z.array(z.union([z.string().max(500), z.number()])).max(20).default([]),
  tolerance: z.number().min(0).optional(),
  /** ORDER / PARSONS: items in the CORRECT order (shown shuffled) */
  items: z.array(z.object({ id: z.string().min(1).max(40), textEn: z.string().max(2000).default(''), textAr: z.string().max(2000).default('') })).max(15).default([]),
  /** MATCH / MATCH_CODE: correct pairs (right side shown shuffled) */
  pairs: z.array(z.object({ id: z.string().min(1).max(40), left: z.string().max(2000), right: z.string().max(2000) })).max(10).default([]),
  /** WRITE_CODE tests (browser) */
  // S100 (owner 29/11): hidden = the expected output never reaches the student; the server compares the outputs itself
  tests: z.array(z.object({ id: z.string().min(1).max(40), input: z.string().max(5000).default(''), expected: z.string().max(5000), points: z.number().min(0).max(100).default(1), hidden: z.boolean().default(false) })).max(20).default([]),
  starter: z.string().max(10000).optional(),
  skillIds: z.array(z.string()).max(10).optional(),
  // ── the general engines (same fields as the interactive video, lib/videos/interactive.ts) ──
  formula: z.string().trim().max(300).optional(),
  vars: z.array(z.object({ name: z.string().trim().regex(/^[A-Za-z]\w{0,11}$/), min: z.number(), max: z.number(), step: z.number().positive().max(1e6).default(1) })).max(6).optional(),
  tolerancePct: z.number().min(0).max(50).optional(),
  unit: z.string().trim().max(20).optional(),
  image: z.string().trim().max(1000).refine((u) => !u || u.startsWith('https://') || u.startsWith('/'), 'Picture link must start with https://').optional(),
  zones: z.array(z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), w: z.number().min(1).max(100), h: z.number().min(1).max(100) })).max(10).optional(),
  robot: arenaSchema.nullable().optional(),
  htmlFile: z.object({ fileId: z.string().min(1).max(40), name: z.string().max(200).default('') }).nullable().optional(),
  htmlRule: z.enum(['KEY', 'TEXT', 'NUMBER']).optional(),
  htmlNumber: z.number().nullable().optional(),
  htmlHeight: z.number().int().min(200).max(900).optional(),
  /** a hint the student may ask for during the try */
  hintEn: z.string().trim().max(500).optional(),
  hintAr: z.string().trim().max(500).optional(),
  /** owner 30/11: the hint of THIS question switched off / how much of its points are kept after the hint (else the quiz's) */
  hintOff: z.boolean().optional(),
  hintKeepPct: z.number().min(0).max(100).nullable().optional(),
  /** S493 (owner 8/12, optional): «why is this the answer» — shown only when the answers are shown (never during a try) */
  explainEn: z.string().trim().max(1000).optional(),
  explainAr: z.string().trim().max(1000).optional(),
})
export type QuizQuestion = z.infer<typeof quizQuestionSchema>

export const QUIZ_KINDS = ['SESSION', 'FINAL'] as const
export const SCORING = ['BEST', 'LAST', 'AVERAGE'] as const
export const QUIZ_ANSWERS = ['NEVER', 'AFTER_SUBMIT', 'AFTER_CLOSE'] as const

export const quizDataSchema = z.object({
  /** owner 30/11: hints in this quiz on / off, and how much of a question's points are kept after its hint */
  hintsOn: z.boolean().default(true),
  hintKeepPct: z.number().min(0).max(100).default(50),
  kind: z.enum(QUIZ_KINDS).default('SESSION'),
  instructionsEn: z.string().max(10000).default(''),
  instructionsAr: z.string().max(10000).default(''),
  questions: z.array(quizQuestionSchema).max(100).default([]),
  /** draw N random questions from the bank of this course / level (with optional difficulty / skill filter) */
  bank: z.object({ count: z.number().int().min(1).max(100), levelOnly: z.boolean().default(true), difficulty: z.number().int().min(1).max(3).nullish(), skillId: z.string().nullish() }).nullish(),
  timeLimitMin: z.number().int().min(0).max(300).default(0),
  /** null = default: 2 for session quizzes, 1 for the final exam */
  attempts: z.number().int().min(1).max(10).nullish(),
  scoring: z.enum(SCORING).default('BEST'),
  shuffleQuestions: z.boolean().default(true),
  shuffleOptions: z.boolean().default(true),
  passMark: z.number().min(0).max(100).default(50),
  showAnswers: z.enum(QUIZ_ANSWERS).default('AFTER_CLOSE'),
  /** students can start only after the instructor opens it in class (default for the final exam) */
  requireInstructorOpen: z.boolean().nullish(),
  /** the final exam may be done on paper: the instructor types the score and uploads a scan */
  allowPaper: z.boolean().default(true),
}).refine((d) => d.questions.length > 0 || !!d.bank, 'Add questions or take them from the bank')
export type QuizData = z.infer<typeof quizDataSchema>

export const attemptsAllowed = (q: QuizData) => q.attempts ?? (q.kind === 'FINAL' ? 1 : 2)
export const needsInstructorOpen = (q: QuizData) => q.requireInstructorOpen ?? q.kind === 'FINAL'

// ───────────────────────── random order (seeded, so a resumed attempt keeps its order) ─────────────────────────

function seeded(seed: string) {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19) }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}
export function shuffle<T>(arr: T[], seed: string): T[] {
  const r = seeded(seed), out = [...arr]
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] }
  return out
}

/** Picks `count` random questions (seeded) from a bank list. */
export const drawFromBank = <T>(bank: T[], count: number, seed: string): T[] => shuffle(bank, seed).slice(0, count)

// ───────────────────────── the shared engines ─────────────────────────

/** A quiz question seen as an interactive-video item, to use the same grading / numbers (lib/videos/interactive.ts). */
export function asEngineItem(q: QuizQuestion) {
  return itemSchema.parse({
    id: q.id, at: 0, kind: 'QUESTION', qtype: q.type, textEn: q.textEn, textAr: q.textAr, points: q.points,
    formula: q.formula ?? '', vars: q.vars ?? [], tolerancePct: q.tolerancePct ?? 1, unit: q.unit ?? '',
    image: q.image ?? '', zones: q.zones ?? [], robot: q.robot ?? null,
    htmlFile: q.htmlFile ?? null, htmlRule: q.htmlRule ?? 'KEY', htmlNumber: q.htmlNumber ?? null, htmlHeight: q.htmlHeight ?? 380,
    accepted: q.correct.map(String).filter(Boolean).slice(0, 10),
  })
}
/** MATCH: the right side gets its own id per try, so the ids never tell which goes with which (S100-like fix 30/11) */
export function rightIdOf(seed: string, pairId: string) {
  let h = 2166136261
  for (const c of `${seed}:${pairId}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) }
  return `r${(h >>> 0).toString(36)}`
}

// ───────────────────────── what the student gets ─────────────────────────

/** The question for the browser: no correct answers, options / items / right side in the attempt's order. */
export function stripQuestion(q: QuizQuestion, seed: string, shuffleOptions: boolean) {
  // FORMULA: the question with THIS try's numbers (the formula is never sent)
  const vals = q.type === 'FORMULA' ? formulaValues(asEngineItem(q), seed) : {}
  const base = {
    id: q.id, type: q.type, textEn: fillVals(q.textEn, vals), textAr: fillVals(q.textAr, vals), points: q.points, media: q.media, code: q.code, language: q.language, starter: q.starter,
    hasHint: !!(q.hintEn || q.hintAr) && !q.hintOff,
    ...(q.hintEn || q.hintAr ? { hintKeepPct: q.hintKeepPct ?? 50 } : {}),
    ...(q.type === 'FORMULA' && q.unit ? { unit: q.unit } : {}),
    ...(q.image ? { image: q.image } : {}),
    ...(q.type === 'ROBOT' && q.robot ? { robot: q.robot } : {}),
    ...(q.type === 'HTML' && q.htmlFile ? { html: true, htmlHeight: q.htmlHeight ?? 380 } : {}),
  }
  const opts = shuffleOptions && q.type !== 'TRUE_FALSE' ? shuffle(q.options, `${seed}:o:${q.id}`) : q.options
  return {
    ...base,
    options: opts.map((o) => ({ id: o.id, textEn: o.textEn, textAr: o.textAr, code: o.code, media: o.media })),
    // never shown already in the right order (the shown order is the starting answer)
    items: q.type === 'ORDER' || q.type === 'PARSONS' ? (() => { const x = shuffle(q.items, `${seed}:i:${q.id}`); return x.length > 1 && x.every((it, k) => it.id === q.items[k].id) ? [...x.slice(1), x[0]] : x })() : [],
    left: q.type === 'MATCH' || q.type === 'MATCH_CODE' ? q.pairs.map((p) => ({ id: p.id, text: p.left })) : [],
    right: q.type === 'MATCH' || q.type === 'MATCH_CODE' ? shuffle(q.pairs.map((p) => ({ id: rightIdOf(seed, p.id), text: p.right })), `${seed}:m:${q.id}`) : [],
    blanks: q.type === 'FILL_BLANK' ? Math.max(1, (q.code?.match(/___/g) ?? []).length) : 0,
    lines: q.type === 'FIND_BUG' ? (q.code ?? '').split('\n').length : 0,
    tests: q.type === 'WRITE_CODE' ? q.tests.map((t) => ({ id: t.id, input: t.input, expected: (t as { hidden?: boolean }).hidden ? '' : t.expected, points: t.points, hidden: !!(t as { hidden?: boolean }).hidden })) : [],
  }
}

// ───────────────────────── grading ─────────────────────────

export const normalizeCodeOutput = (s: string) => String(s ?? '').replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n').trim()
export type QuizAnswer = string | number | string[] | Record<string, string> | { results: { id: string; passed?: boolean; output?: string }[]; code: string } | null | undefined
export interface QuizResult { id: string; points: number; max: number; correct: boolean; review?: boolean; hint?: boolean }

/** One question. `answer` shapes: id / ids / text / number / ordered ids / {leftId: rightId} / blanks[] / {code, results}. `seed` = the try. */
export function gradeQuizQuestion(q: QuizQuestion, answer: QuizAnswer, seed = 'preview', extra: { htmlKey?: { k: number; ok: boolean; group: string }[] } = {}): QuizResult {
  const r: QuizResult = { id: q.id, points: 0, max: q.points, correct: false }
  if (answer === undefined || answer === null || answer === '') return q.type === 'WRITE_CODE' ? { ...r, review: true } : r
  const full = (ok: boolean): QuizResult => ({ ...r, correct: ok, points: ok ? q.points : 0 })
  const part = (good: number, total: number): QuizResult => {
    const pts = total ? Math.round((q.points * good / total) * 100) / 100 : 0
    return { ...r, points: pts, correct: good === total && total > 0 }
  }
  switch (q.type) {
    case 'SINGLE': case 'MULTI': case 'TRUE_FALSE': case 'NUMBER': case 'SHORT':
      return gradeBasic(q as unknown as BasicQuestion, answer as never) as QuizResult
    case 'PICTURE': case 'CHOOSE_CODE': case 'ERROR_MEANING':
      return full(q.correct.map(String).includes(String(answer)))
    case 'ORDER': case 'PARSONS': {
      const want = q.items.map((i) => i.id)
      return full(Array.isArray(answer) && answer.length === want.length && want.every((id, i) => answer[i] === id))
    }
    case 'MATCH': case 'MATCH_CODE': {
      const a = answer as Record<string, string>
      return part(q.pairs.filter((p) => a?.[p.id] === rightIdOf(seed, p.id)).length, q.pairs.length)
    }
    case 'CODE_OUTPUT':
      return full(q.correct.some((c) => normalizeCodeOutput(String(c)) === normalizeCodeOutput(String(answer))))
    case 'CODE_VALUE': {
      const n = Number(normalizeText(String(answer)).replace(',', '.'))
      return full(q.correct.some((c) => (typeof c === 'number' || /^-?\d+(\.\d+)?$/.test(String(c))) && Number.isFinite(n)
        ? Math.abs(Number(c) - n) <= (q.tolerance ?? 0) + 1e-9
        : normalizeText(String(c)).replace(/^["']|["']$/g, '') === normalizeText(String(answer)).replace(/^["']|["']$/g, '')))
    }
    case 'FIND_BUG':
      return full(q.correct.map(Number).includes(Number(answer)))
    case 'FILL_BLANK': {
      const given = Array.isArray(answer) ? answer : [String(answer)]
      const good = q.correct.filter((acc, i) => String(acc).split('|').map((x) => normalizeText(x)).includes(normalizeText(String(given[i] ?? '')))).length
      return part(good, q.correct.length)
    }
    case 'WRITE_CODE': {
      // S100: the browser ran the code; the SERVER compares each output with the expected one (its «passed» is ignored)
      const a = answer as { results?: { id: string; output?: string | null }[] }
      const total = q.tests.reduce((s, t) => s + t.points, 0) || 1
      const graded = gradeCodeOutputs(q.tests as { id: string; expected: string }[], a?.results ?? [])
      const passed = q.tests.filter((t) => graded.some((x) => x.id === t.id && x.passed)).reduce((s, t) => s + t.points, 0)
      return { ...r, points: Math.round((q.points * passed / total) * 100) / 100, correct: passed === total, review: true }
    }
    case 'FORMULA': case 'HOTSPOT': case 'ROBOT': case 'HTML':
      return full(gradeItem(asEngineItem(q), answer as never, undefined, seed, extra).correct === true)
    default:
      return r
  }
}

export interface GradeOptions { seed?: string; hints?: string[]; htmlKeys?: Record<string, { k: number; ok: boolean; group: string }[]> }
export function gradeQuiz(questions: QuizQuestion[], answers: Record<string, QuizAnswer>, o: GradeOptions = {}) {
  const hinted = new Set(o.hints ?? [])
  const detail = questions.map((q) => {
    const d = gradeQuizQuestion(q, answers?.[q.id], o.seed, { htmlKey: o.htmlKeys?.[q.id] })
    // S104: a hint asked during the try keeps only part of this question (owner 30/11: the % is a setting, 50 by default)
    const keep = (q.hintKeepPct ?? 50) / 100
    return hinted.has(q.id) ? { ...d, points: Math.round(d.points * keep * 100) / 100, hint: true } : d
  })
  return {
    score: Math.round(detail.reduce((s, d) => s + d.points, 0) * 100) / 100,
    max: questions.reduce((s, q) => s + q.points, 0),
    detail,
    needsReview: detail.some((d) => d.review),
  }
}

// ───────────────────────── attempts ─────────────────────────

export interface StartCheck { ok: boolean; code?: string; message?: string; resume?: boolean }

export function canStart(o: { now: Date; used: number; allowed: number; hasActive: boolean; needsOpen: boolean; isOpen: boolean; closesAt: Date | null }): StartCheck {
  if (o.hasActive) return { ok: true, resume: true }
  if (o.needsOpen && !o.isOpen) return { ok: false, code: 'NOT_OPEN', message: 'Your instructor has not opened this quiz yet · المدرب لسه مافتحش الكويز ده' }
  if (o.closesAt && o.now.getTime() > o.closesAt.getTime()) return { ok: false, code: 'CLOSED', message: 'This quiz is closed · الكويز ده اتقفل' }
  if (o.used >= o.allowed) return { ok: false, code: 'NO_ATTEMPTS', message: 'No tries left · خلصت محاولاتك' }
  return { ok: true }
}

/** Deadline of a new attempt (null = no time limit); never after the quiz closes. */
export function deadlineFor(start: Date, timeLimitMin: number, closesAt: Date | null): Date | null {
  const byLimit = timeLimitMin > 0 ? new Date(start.getTime() + timeLimitMin * 60_000) : null
  if (byLimit && closesAt) return byLimit < closesAt ? byLimit : closesAt
  return byLimit ?? closesAt
}

/** Answers are accepted until the deadline + a short grace for a slow network. */
export const GRACE_MS = 30_000
export const isExpired = (deadlineAt: Date | null, now: Date) => !!deadlineAt && now.getTime() > deadlineAt.getTime() + GRACE_MS

/** The student's quiz score from their graded attempts (paper results count as an attempt). */
export function quizScore(attempts: { score: number | null; maxScore: number | null; createdAt: Date }[], scoring: (typeof SCORING)[number]): { score: number; max: number; percent: number } | null {
  const done = attempts.filter((a) => a.score !== null && a.maxScore)
  if (!done.length) return null
  const pct = (a: (typeof done)[number]) => (a.score! / a.maxScore!) * 100
  let pick: number
  if (scoring === 'LAST') pick = pct([...done].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0])
  else if (scoring === 'AVERAGE') pick = done.reduce((s, a) => s + pct(a), 0) / done.length
  else pick = Math.max(...done.map(pct))
  const ref = done[done.length - 1]
  return { score: Math.round((pick / 100) * ref.maxScore! * 100) / 100, max: ref.maxScore!, percent: Math.round(pick * 100) / 100 }
}

// ───────────────────────── item analysis (managers) ─────────────────────────

/** Per question: how many answered, % correct, the most chosen wrong option. */
export function itemAnalysis(rows: { questions: QuizQuestion[]; answers: Record<string, QuizAnswer>; detail: QuizResult[] }[]) {
  const map = new Map<string, { id: string; textEn: string; textAr: string; type: string; answered: number; correct: number; wrong: Record<string, number> }>()
  const arabic: Record<string, string> = {} // the wrong option's words in Arabic
  for (const row of rows) {
    for (const q of row.questions) {
      const m = map.get(q.id) ?? { id: q.id, textEn: q.textEn || q.textAr, textAr: q.textAr || q.textEn, type: q.type, answered: 0, correct: 0, wrong: {} }
      const d = row.detail.find((x) => x.id === q.id)
      const a = row.answers?.[q.id]
      if (a !== undefined && a !== null && a !== '') {
        m.answered++
        if (d?.correct) m.correct++
        else if (typeof a === 'string' || typeof a === 'number') {
          const o = q.options.find((x) => x.id === String(a)), label = o?.textEn || o?.textAr || String(a)
          arabic[`${q.id}:${label}`] = o?.textAr || label
          m.wrong[label] = (m.wrong[label] ?? 0) + 1
        }
      }
      map.set(q.id, m)
    }
  }
  return [...map.values()].map((m) => {
    const commonWrong = Object.entries(m.wrong).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    return { ...m, percentCorrect: m.answered ? Math.round((m.correct / m.answered) * 100) : null, commonWrong, commonWrongAr: commonWrong === null ? null : arabic[`${m.id}:${commonWrong}`] }
  }).sort((a, b) => (a.percentCorrect ?? 101) - (b.percentCorrect ?? 101))
}
