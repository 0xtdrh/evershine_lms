/** S2770 «carry on from where you stopped»: the newest open lesson the student did not finish — or the next one when he did. Server only. */
import { prisma } from '@/lib/prisma'
import { visibleTo } from '@/lib/curriculum/blocks'

import { studentLessonAccess } from './engine'

export interface ContinueLesson { sessionId: string; groupId: string; number: number; titleEn: string; titleAr: string; course: string; done: number; total: number; next: boolean; video: { at: number; of: number } | null }

export async function continueLesson(studentId: string, userId: string): Promise<ContinueLesson | null> {
  const since = new Date(Date.now() - 60 * 86_400_000)
  const [views, watch] = await Promise.all([
    prisma.lessonView.findMany({ where: { userId, studentId, classSectionId: { not: null }, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 200, select: { sessionId: true, classSectionId: true, createdAt: true } }),
    prisma.videoWatch.findMany({ where: { studentId, lastAt: { gte: since } }, orderBy: { lastAt: 'desc' }, take: 30, select: { sessionId: true, classSectionId: true, lastAt: true, lastPosition: true, durationSec: true, completedAt: true } }),
  ])
  const all = [...views.map((v) => ({ s: v.sessionId, g: v.classSectionId!, at: v.createdAt })), ...watch.map((w) => ({ s: w.sessionId, g: w.classSectionId, at: w.lastAt }))].sort((a, b) => b.at.getTime() - a.at.getTime())
  const seen = new Set<string>()
  const newest = all.filter((x) => { const k = `${x.s}:${x.g}`; return seen.has(k) ? false : (seen.add(k), true) }).slice(0, 4)
  for (const x of newest) {
    const a = await studentLessonAccess(studentId, x.g, x.s, 'OPEN')
    if (!a.ok || !a.group) continue
    const open = a.group.sessions.filter((s) => s.open), i = open.findIndex((s) => s.id === x.s)
    const mine = await ticks(studentId, x.s)
    const w = watch.find((v) => v.sessionId === x.s && v.classSectionId === x.g && !v.completedAt && v.lastPosition > 5)
    const pick = mine.total > 0 && mine.done >= mine.total ? open[i + 1] : open[i]
    if (!pick) continue
    const t = pick.id === x.s ? mine : await ticks(studentId, pick.id)
    if (pick.id !== x.s && t.total > 0 && t.done >= t.total) continue // he already did the next one too
    return { sessionId: pick.id, groupId: x.g, number: pick.number, titleEn: pick.titleEn, titleAr: pick.titleAr, course: a.group.group.courseName, ...t, next: pick.id !== x.s, video: pick.id === x.s && w ? { at: w.lastPosition, of: w.durationSec } : null }
  }
  return null
}
async function ticks(studentId: string, sessionId: string) {
  const blocks = (await prisma.curriculumBlock.findMany({ where: { sessionId }, select: { id: true, audience: true } })).filter((b) => visibleTo(b.audience, 'STUDENT'))
  const done = blocks.length ? await prisma.lessonProgress.count({ where: { studentId, blockId: { in: blocks.map((b) => b.id) } } }) : 0
  return { done, total: blocks.length }
}
