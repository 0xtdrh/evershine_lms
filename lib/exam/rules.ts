/**
 * S2771 (owner 25/12): each lecture is an explanation, a homework or an EXAM — the same interactive lesson, other rules.
 *  EXPLAIN   as always: hints, the verdict and the right answer at once.
 *  HOMEWORK  hints and the verdict, never the right answer (he finds it himself).
 *  EXAM      hidden until he presses «start», a clock on the server, one try, one answer per question, nothing said until
 *            the end; the mark is counted on the server and goes into the level result.
 * A setting of the session (curriculum editors), so it may change on a published version too — an exam a child already
 * started keeps the minutes it started with. Pure (tests/exam-mode.test.ts).
 */
import { z } from 'zod'
import type { InteractiveVideo } from '@/lib/videos/interactive'

export const WORK_KINDS = ['EXPLAIN', 'HOMEWORK', 'EXAM'] as const
export type WorkKind = (typeof WORK_KINDS)[number]
export const WORK_TEXT: Record<WorkKind, [string, string]> = { EXPLAIN: ['Explanation', 'شرح'], HOMEWORK: ['Homework', 'واجب'], EXAM: ['Exam', 'امتحان'] }

export const workSchema = z.object({ kind: z.enum(WORK_KINDS), minutes: z.number().int().min(5).max(240).default(30) })
export type SessionWork = z.infer<typeof workSchema>
export const readWork = (v: unknown): SessionWork => { const p = workSchema.safeParse(v); return p.success ? p.data : { kind: 'EXPLAIN', minutes: 30 } }

export type ExamState = 'NONE' | 'NOT_STARTED' | 'RUNNING' | 'OVER'
/** a few seconds of grace: the last answer sent as the clock ends still arrives */
export const GRACE_MS = 5_000
export function examState(work: SessionWork, row: { deadlineAt: Date; endedAt: Date | null; waiting?: boolean } | null, now: Date): ExamState {
  if (work.kind !== 'EXAM') return 'NONE'
  if (!row || row.waiting) return 'NOT_STARTED' // waiting = another try was given, he has not pressed «start» yet
  return row.endedAt || now.getTime() > row.deadlineAt.getTime() + GRACE_MS ? 'OVER' : 'RUNNING'
}
export const deadlineOf = (start: Date, minutes: number) => new Date(start.getTime() + minutes * 60_000)

/** the interactive video as the student gets it in this kind of lecture */
export function workInteractive(iv: InteractiveVideo, kind: WorkKind): InteractiveVideo {
  if (kind === 'HOMEWORK') return { ...iv, showAnswer: false }
  if (kind !== 'EXAM') return iv
  return { ...iv, hintsOn: false, showAnswer: false, showScore: false, items: iv.items.map((i) => ({ ...i, onWrong: 'CONTINUE' as const, explainEn: '', explainAr: '' })) }
}

type Part = { type: string; data: unknown; titleAr?: string | null; titleEn?: string | null }
/** what an exam can really count, and what it cannot (the editor is told before the children meet it) */
export function examParts(blocks: Part[], htmlKeys: (fileId: string) => number): { questions: number; warnings: { en: string; ar: string }[] } {
  let questions = 0
  const warnings: { en: string; ar: string }[] = []
  const name = (b: Part) => b.titleAr || b.titleEn || b.type
  for (const b of blocks) {
    const d = (b.data ?? {}) as { interactive?: { items?: { kind?: string; qtype?: string }[] }; fileId?: string }
    if (b.type === 'VIDEO') questions += (d.interactive?.items ?? []).filter((i) => (i.kind ?? 'QUESTION') === 'QUESTION' && i.qtype !== 'SHORT').length
    else if (b.type === 'HTML') {
      const n = d.fileId ? htmlKeys(d.fileId) : 0
      questions += n
      if (!n) warnings.push({ en: `«${name(b)}» marks itself on the child's device, so it is not counted in an exam.`, ar: `«${name(b)}» بيصحّح نفسه على جهاز الطفل، فمش هيتحسب في الامتحان.` })
    } else if (b.type === 'H5P') warnings.push({ en: `«${name(b)}» (H5P) shows the right answers at once and is not counted in an exam.`, ar: `«${name(b)}» (H5P) بيظهر الإجابة الصح على طول ومش هيتحسب في الامتحان.` })
  }
  if (!questions) warnings.unshift({ en: 'There is no question the server can mark here yet: add questions inside a video or an HTML file with answer buttons.', ar: 'مفيش هنا أي سؤال السيرفر يقدر يصحّحه لسه: ضيف أسئلة جوه فيديو أو ملف HTML فيه أزرار إجابة.' })
  return { questions, warnings }
}
export const pctOf = (score: number | null, max: number | null) => (score != null && max ? Math.round((score / max) * 1000) / 10 : null)
