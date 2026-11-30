/**
 * S75 batch B reports (owner 29/11 «التقارير للطالب وولي الأمر والإدارة»): the interactive activities of a student —
 * interactive videos, HTML lesson files and H5P — with the score, whether finished, the tries and each question's
 * answer. Used by the parent's «Results & homework» tab, the parent home news, the monthly / level report and the
 * learning analytics. Server-only. Never money.
 */

import { prisma } from '@/lib/prisma'

export interface ActivityAnswer { question: string; answer: string; correct: boolean; firstCorrect: boolean; tries: number; written?: boolean }
export interface ActivityRow {
  blockId: string; kind: 'VIDEO' | 'HTML' | 'H5P'
  titleEn: string; titleAr: string
  session: { number: number; titleEn: string; titleAr: string } | null
  percent: number | null; completed: boolean; attempts: number; flagged: boolean; at: Date
  answers: ActivityAnswer[]
}

const pct = (s: number | null, m: number | null) => (s != null && m ? Math.round((s / m) * 1000) / 10 : null)

function cleanAnswers(v: unknown): ActivityAnswer[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, 100).flatMap((r) => {
    if (!r || typeof r !== 'object') return []
    const o = r as Record<string, unknown>
    return [{ question: String(o.question ?? '').slice(0, 300), answer: String(o.answer ?? '').slice(0, 200), correct: o.correct === true, firstCorrect: o.firstCorrect === true, tries: Math.max(1, Number(o.tries) || 1), ...(o.written ? { written: true } : {}) }]
  })
}

/** Every interactive activity of a student in some groups (newest first). */
export async function studentActivities(studentId: string, groupIds: string[]): Promise<ActivityRow[]> {
  if (!groupIds.length) return []
  const rows = await prisma.h5PResult.findMany({ where: { studentId, classSectionId: { in: groupIds } }, orderBy: { updatedAt: 'desc' }, take: 200 })
  if (!rows.length) return []
  const blocks = await prisma.curriculumBlock.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.blockId))] } }, select: { id: true, type: true, titleEn: true, titleAr: true, sessionId: true } })
  const sessions = await prisma.curriculumSession.findMany({ where: { id: { in: [...new Set(blocks.map((b) => b.sessionId))] } }, select: { id: true, number: true, titleEn: true, titleAr: true } })
  return rows.flatMap((r) => {
    const b = blocks.find((x) => x.id === r.blockId)
    if (!b) return []
    const s = sessions.find((x) => x.id === b.sessionId)
    const kind = (b.type === 'VIDEO' || b.type === 'HTML' ? b.type : 'H5P') as ActivityRow['kind']
    const name: Record<ActivityRow['kind'], [string, string]> = { VIDEO: ['Interactive video', 'فيديو تفاعلي'], HTML: ['Lesson activity', 'نشاط الدرس'], H5P: ['Activity', 'نشاط'] }
    return [{
      blockId: r.blockId, kind,
      titleEn: b.titleEn || name[kind][0], titleAr: b.titleAr || b.titleEn || name[kind][1],
      session: s ? { number: s.number, titleEn: s.titleEn ?? '', titleAr: s.titleAr ?? '' } : null,
      percent: pct(r.score, r.maxScore), completed: r.completed, attempts: r.attempts, flagged: !!r.flag, at: r.updatedAt,
      answers: cleanAnswers(r.details),
    }]
  })
}

/** For the reports: how many activities were finished and their average (flagged scores left out). */
export async function activitySummary(studentId: string, groupIds: string[], sessionIds?: string[]) {
  if (!groupIds.length) return { done: 0, average: null as number | null }
  const rows = await prisma.h5PResult.findMany({ where: { studentId, classSectionId: { in: groupIds }, ...(sessionIds ? { sessionId: { in: sessionIds } } : {}) }, select: { score: true, maxScore: true, completed: true, flag: true } })
  const scored = rows.filter((r) => !r.flag && r.maxScore && r.score != null).map((r) => pct(r.score, r.maxScore)!)
  return { done: rows.filter((r) => r.completed).length, average: scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 10) / 10 : null }
}
