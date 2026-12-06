/**
 * Item 6 batch 6-6 (owner 1/12): ONE engine for the «choose a track» test and the «placement (level)» test. Pure rules.
 *  - TRACK: every answer gives points to outcomes; the outcome with the most points wins (ties → the first in the list).
 *  - LEVEL: questions carry a level (0 = easiest). The child starts at `startLevel` and climbs: `perLevel` questions per
 *    level; a level is passed with ≥ `passRight` right; `stopAfterWrong` wrong answers in one level stop the test early.
 *    The result is the highest level passed (outcomes are listed by level). Never more than `maxQuestions`.
 *  - The browser never gets the points or the right answer (stripForPlayer); grading happens on the server.
 * Content (questions, outcomes) is written after the curriculum update; the engine works now. Tests: tests/tests-rules.test.ts.
 */
import { z } from 'zod'

export const TEST_KINDS = ['TRACK', 'LEVEL'] as const
export type TestKind = (typeof TEST_KINDS)[number]

const bi = { en: z.string().trim().max(400).default(''), ar: z.string().trim().max(400).default('') }

export const optionSchema = z.object({
  id: z.string().min(1).max(20),
  textEn: bi.en, textAr: bi.ar,
  imageUrl: z.string().url().max(500).nullish(),
  /** TRACK: points for outcomes { outcomeKey: n } */
  points: z.record(z.string().max(30), z.number().int().min(0).max(10)).default({}),
  /** LEVEL: the right answer */
  correct: z.boolean().default(false),
})
export const questionSchema = z.object({
  id: z.string().min(1).max(20),
  textEn: bi.en, textAr: bi.ar,
  imageUrl: z.string().url().max(500).nullish(),
  /** LEVEL: 0 = easiest */
  level: z.number().int().min(0).max(20).default(0),
  options: z.array(optionSchema).min(2).max(6),
})
export const outcomeSchema = z.object({
  key: z.string().min(1).max(30),
  titleEn: bi.en, titleAr: bi.ar,
  textEn: z.string().trim().max(1500).default(''), textAr: z.string().trim().max(1500).default(''),
  imageUrl: z.string().url().max(500).nullish(),
  emoji: z.string().max(8).nullish(),
  /** what to book: a website course page (listing slug) */
  courseSlug: z.string().max(60).nullish(),
  /** LEVEL tests: the level this outcome means (TechNova sets the starting level from it) */
  levelId: z.string().max(40).nullish(),
})
export const settingsSchema = z.object({
  /** who answers: the parent, the child, or by age (the child from `childFromAge`) */
  answeredBy: z.enum(['PARENT', 'CHILD', 'AGE']).default('AGE'),
  childFromAge: z.number().int().min(3).max(18).default(9),
  minAge: z.number().int().min(2).max(90).nullish(),
  maxAge: z.number().int().min(2).max(90).nullish(),
  maxQuestions: z.number().int().min(1).max(60).default(12),
  /** SUGGEST = «we suggest…» (staff may change it); FINAL = the result is used as it is */
  resultMode: z.enum(['SUGGEST', 'FINAL']).default('SUGGEST'),
  /** ask the mobile (needed to follow up / save on the family file) */
  askPhone: z.boolean().default(true),
  // LEVEL
  startLevel: z.number().int().min(0).max(20).default(0),
  perLevel: z.number().int().min(1).max(10).default(2),
  passRight: z.number().int().min(1).max(10).default(2),
  stopAfterWrong: z.number().int().min(1).max(10).default(2),
})
export type TestQuestion = z.infer<typeof questionSchema>
export type TestOutcome = z.infer<typeof outcomeSchema>
export type TestSettings = z.infer<typeof settingsSchema>
export type Answers = Record<string, string> // questionId → optionId

// ── TRACK ────────────────────────────────────────────────────────────────────

export function scoreTrack(questions: TestQuestion[], outcomes: TestOutcome[], answers: Answers) {
  const scores: Record<string, number> = Object.fromEntries(outcomes.map((o) => [o.key, 0]))
  for (const q of questions) {
    const opt = q.options.find((o) => o.id === answers[q.id])
    if (!opt) continue
    for (const [k, n] of Object.entries(opt.points)) if (k in scores) scores[k] += n
  }
  let best: TestOutcome | null = null
  for (const o of outcomes) if (!best || scores[o.key] > scores[best.key]) best = o
  return { scores, outcome: best }
}

// ── LEVEL (adaptive) ─────────────────────────────────────────────────────────

export type LevelState = { askedIds: string[]; done: boolean; passedLevel: number | null; reason: 'MAX' | 'WRONG' | 'TOP' | 'NO_MORE' | null }

/** Replays the answers so far: which level the child is on, what was passed, whether the test is over. */
export function levelState(questions: TestQuestion[], s: TestSettings, answers: Answers, order: string[]): LevelState {
  const levels = [...new Set(questions.map((q) => q.level))].sort((a, b) => a - b)
  const askedIds = order.filter((id) => answers[id] != null)
  let passedLevel: number | null = null
  let i = Math.max(0, levels.findIndex((l) => l >= s.startLevel))
  if (levels.length && levels[i] > s.startLevel && i > 0) i = i - 1
  // a level before the start counts as passed
  if (levels.length && i > 0) passedLevel = levels[i - 1]
  while (i < levels.length) {
    const lv = levels[i]
    const inLevel = askedIds.map((id) => questions.find((q) => q.id === id)!).filter((q) => q && q.level === lv)
    const right = inLevel.filter((q) => q.options.find((o) => o.id === answers[q.id])?.correct).length
    const wrong = inLevel.length - right
    if (wrong >= s.stopAfterWrong) return { askedIds, done: true, passedLevel, reason: 'WRONG' }
    if (inLevel.length >= s.perLevel || inLevel.length >= questions.filter((q) => q.level === lv).length) {
      if (right >= Math.min(s.passRight, inLevel.length)) { passedLevel = lv; i++; continue }
      return { askedIds, done: true, passedLevel, reason: 'WRONG' }
    }
    if (askedIds.length >= s.maxQuestions) return { askedIds, done: true, passedLevel, reason: 'MAX' }
    return { askedIds, done: false, passedLevel, reason: null }
  }
  return { askedIds, done: true, passedLevel, reason: 'TOP' }
}

/** The next question: the next unasked one of the current level (by list order), or null when the test is over. */
export function nextLevelQuestion(questions: TestQuestion[], s: TestSettings, answers: Answers, order: string[]): TestQuestion | null {
  const st = levelState(questions, s, answers, order)
  if (st.done) return null
  const levels = [...new Set(questions.map((q) => q.level))].sort((a, b) => a - b)
  const current = levels.find((l) => (st.passedLevel == null ? l >= Math.min(s.startLevel, levels[levels.length - 1]) : l > st.passedLevel)) ?? null
  if (current == null) return null
  return questions.find((q) => q.level === current && !st.askedIds.includes(q.id)) ?? null
}

/** Outcomes are listed by level: the passed level picks the outcome at that place (nothing passed → the first). */
export function levelOutcome(outcomes: TestOutcome[], questions: TestQuestion[], passedLevel: number | null) {
  if (!outcomes.length) return null
  const levels = [...new Set(questions.map((q) => q.level))].sort((a, b) => a - b)
  const idx = passedLevel == null ? 0 : Math.min(outcomes.length - 1, levels.indexOf(passedLevel) + 1)
  return outcomes[Math.max(0, idx)]
}

// ── the player never sees points / right answers ─────────────────────────────

export function stripQuestion(q: TestQuestion) {
  return { id: q.id, textEn: q.textEn, textAr: q.textAr, imageUrl: q.imageUrl ?? null, options: q.options.map((o) => ({ id: o.id, textEn: o.textEn, textAr: o.textAr, imageUrl: o.imageUrl ?? null })) }
}

/** Who should hold the phone for this age. */
export function whoAnswers(s: TestSettings, age: number | null): 'PARENT' | 'CHILD' {
  if (s.answeredBy !== 'AGE') return s.answeredBy
  return age != null && age >= s.childFromAge ? 'CHILD' : 'PARENT'
}

/** Can this test be published? (questions, outcomes, points / right answers that make sense) */
export function checkTest(kind: TestKind, questions: TestQuestion[], outcomes: TestOutcome[]): { en: string; ar: string }[] {
  const out: { en: string; ar: string }[] = []
  if (!questions.length) out.push({ en: 'Add questions', ar: 'ضيف أسئلة' })
  if (outcomes.length < (kind === 'TRACK' ? 2 : 1)) out.push({ en: kind === 'TRACK' ? 'Add at least 2 results' : 'Add the results (one per level)', ar: kind === 'TRACK' ? 'ضيف نتيجتين على الأقل' : 'ضيف النتايج (واحدة لكل مستوى)' })
  for (const q of questions) {
    if (!q.textAr && !q.textEn) out.push({ en: 'A question has no text', ar: 'فيه سؤال من غير كلام' })
    if (kind === 'LEVEL' && !q.options.some((o) => o.correct)) out.push({ en: `«${q.textEn || q.textAr}» has no right answer`, ar: `«${q.textAr || q.textEn}» مالوش إجابة صح` })
    if (kind === 'TRACK' && !q.options.some((o) => Object.values(o.points).some((n) => n > 0))) out.push({ en: `«${q.textEn || q.textAr}» gives no points`, ar: `«${q.textAr || q.textEn}» مابيدّيش نقط` })
  }
  return out
}

// ── Registration د3 «discover your path» (owner 5/12) ───────────────────────

/** From this age the registration offers «discover your path» (optional: «I know what I want» skips it). */
export const PATH_MIN_AGE = 8

/** A family person's key: «m:<memberId>» before the child is a student, «s:<studentId>» after — a try saved on
 *  either key belongs to the same child. */
export function personKeysOf(p: { key: string; memberId?: string | null; studentId?: string | null }): string[] {
  return [...new Set([p.key, p.memberId ? `m:${p.memberId}` : null, p.studentId ? `s:${p.studentId}` : null].filter(Boolean) as string[])]
}

/** The newest finished try of each kind for one child (tries are given newest first or in any order). */
export function latestPath<T extends { kind: string; personKey: string | null; finishedAt: Date | string | null }>(tries: T[], keys: string[]): { TRACK: T | null; LEVEL: T | null } {
  const mine = tries.filter((t) => t.finishedAt && t.personKey && keys.includes(t.personKey))
    .sort((a, b) => new Date(b.finishedAt!).getTime() - new Date(a.finishedAt!).getTime())
  return { TRACK: mine.find((t) => t.kind === 'TRACK') ?? null, LEVEL: mine.find((t) => t.kind === 'LEVEL') ?? null }
}

/** A level test said one level but the child already learns at another → the team is told (never moved by itself). */
export function levelDiffers(resultLevelId: string | null | undefined, groupLevelIds: string[]): boolean {
  return !!resultLevelId && groupLevelIds.length > 0 && !groupLevelIds.includes(resultLevelId)
}
