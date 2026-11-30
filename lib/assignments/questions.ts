/**
 * Batch 2 (owner 30/11 «اعمل التلاتة»): homework questions use the FULL quiz question set (order, match, code, formula with
 * numbers per student, picture, robot, HTML…) — one system. The five old types keep their own simple grading
 * (lib/assignments/rules.ts); every other type is stripped and graded by the quiz engine (lib/quizzes/rules.ts).
 * Lives apart from rules.ts on purpose (quizzes/rules imports assignments/rules: no import cycle). Server + client safe.
 */

import { gradeQuestions, QUESTION_TYPES, stripForStudent, type AssignmentData, type Question } from './rules'
import { gradeQuizQuestion, quizQuestionSchema, stripQuestion, type QuizAnswer, type QuizQuestion } from '@/lib/quizzes/rules'

const BASIC = new Set<string>(QUESTION_TYPES)
export const isBasicQuestion = (q: { type?: string }) => BASIC.has(q.type ?? '')
/** the seed of a student's homework: his numbers / mixed order stay the same on every visit */
export const homeworkSeed = (studentId: string, blockId: string) => `hw:${studentId}:${blockId}`

const asQuiz = (q: unknown): QuizQuestion | null => { const r = quizQuestionSchema.safeParse(q); return r.success ? r.data : null }

/** What the student gets: the old types without their answers, the others the way a quiz try shows them. */
export function stripHomework(a: AssignmentData, seed: string) {
  const base = stripForStudent(a)
  return {
    ...base,
    questions: (a.questions as { type?: string }[]).flatMap((q, k): unknown[] => {
      if (isBasicQuestion(q)) return [base.questions[k]]
      const qq = asQuiz(q)
      return qq ? [stripQuestion(qq, seed, false)] : []
    }),
  }
}

/** Grades every question: the old types as before, the others with the quiz engine (same seed as the student saw). */
export function gradeHomework(qs: Question[], answers: Record<string, unknown>, seed: string, extra: { htmlKeys?: Record<string, { k: number; ok: boolean; group: string }[]> } = {}) {
  const basic = qs.filter(isBasicQuestion)
  const b = gradeQuestions(basic as never, (answers ?? {}) as never)
  const detail = (qs as { id: string; type?: string; points: number }[]).map((q) => {
    if (isBasicQuestion(q)) return b.detail.find((d) => d.id === q.id)!
    const qq = asQuiz(q)
    if (!qq) return { id: q.id, points: 0, max: q.points, correct: false }
    const r = gradeQuizQuestion(qq, (answers?.[q.id] ?? null) as QuizAnswer, seed, { htmlKey: extra.htmlKeys?.[q.id] })
    return { id: q.id, points: r.points, max: r.max, correct: r.correct }
  })
  return { score: Math.round(detail.reduce((s, d) => s + d.points, 0) * 100) / 100, max: (qs as { points?: number }[]).reduce((s, q) => s + (q.points ?? 0), 0), detail }
}

/** the HTML questions that are graded by the file's own buttons (their keys are read on the server) */
export async function homeworkHtmlKeys(qs: Question[]) {
  const out: Record<string, { k: number; ok: boolean; group: string }[]> = {}
  for (const q of qs as { id: string; type?: string }[]) {
    const qq = isBasicQuestion(q) ? null : asQuiz(q)
    if (qq?.type === 'HTML' && (qq.htmlRule ?? 'KEY') === 'KEY' && qq.htmlFile) out[q.id] = await (await import('@/lib/h5p/engine')).fileKey(qq.htmlFile.fileId)
  }
  return out
}
