/**
 * S2050 — Nova points from learning work: homework handed in / graded well, quiz passed, lesson item done, video watched,
 * event attended. Every call goes through the one door `give` (idempotent by refKey, caps + module switch inside).
 * Fire and forget: never throws, never slows the caller's answer.
 */
import { prisma } from '@/lib/prisma'
import { LEARNING_SOURCE, learningRef, passedWork, type LearningKind } from './rules'

type Work = { studentId: string; groupId?: string | null; parts: string[]; reason?: string; byId?: string | null }

/** give the points for one piece of work (awaitable for tests; callers use `void novaLearn(...)`) */
export async function novaLearn(kind: LearningKind, w: Work) {
  try {
    const { give } = await import('./engine')
    return await give({ studentId: w.studentId, source: LEARNING_SOURCE[kind], refKey: learningRef(kind, ...w.parts), groupId: w.groupId ?? null, byId: w.byId ?? null, reason: w.reason })
  } catch (e) {
    console.error('[NOVA_LEARN]', e)
    return null
  }
}

/** homework: handed in (once per homework), and a good grade (once per homework) */
export function novaHomework(s: { studentId: string; groupId: string; blockId: string; graded?: boolean; score?: number | null; maxScore?: number | null; byId?: string | null }) {
  void (async () => {
    await novaLearn('HW', { studentId: s.studentId, groupId: s.groupId, parts: [s.blockId, s.groupId, s.studentId], byId: s.byId })
    if (s.graded && passedWork(s.score, s.maxScore)) await novaLearn('HWG', { studentId: s.studentId, groupId: s.groupId, parts: [s.blockId, s.groupId, s.studentId], byId: s.byId })
  })()
}

/** quiz: the first graded try that passes earns (trying again until passing is fine) */
export function novaQuiz(a: { studentId: string; classSectionId: string; blockId: string; status: string; score: number | null; maxScore: number | null }) {
  if (a.status !== 'GRADED' || !passedWork(a.score, a.maxScore)) return
  void novaLearn('QZ', { studentId: a.studentId, groupId: a.classSectionId, parts: [a.blockId, a.classSectionId, a.studentId] })
}

/** a lesson item done (tick, activity finished); a video watched to the end */
export function novaLesson(studentId: string, groupId: string, blockId: string, video = false) {
  void novaLearn(video ? 'VD' : 'LS', { studentId, groupId, parts: [blockId, studentId] })
}

/** events: an event stamp (attended / crew / brought a friend) earns once per stamp row. Daily, and for one child when the card opens. */
export async function eventPointsSweep(opts: { studentId?: string; days?: number } = {}) {
  const since = new Date(Date.now() - (opts.days ?? 14) * 86400000)
  const rows = await prisma.studentStamp.findMany({
    where: { source: 'EVENT', awardedAt: { gte: since }, ...(opts.studentId ? { studentId: opts.studentId } : {}) },
    select: { id: true, studentId: true, label: true }, take: 2000,
  }).catch(() => [] as { id: string; studentId: string; label: string | null }[])
  if (!rows.length) return 0
  const done = new Set((await prisma.novaPoint.findMany({ where: { refKey: { in: rows.map((r) => learningRef('EV', r.id)) } }, select: { refKey: true } })).map((p) => p.refKey))
  let n = 0
  for (const r of rows) if (!done.has(learningRef('EV', r.id)) && (await novaLearn('EV', { studentId: r.studentId, parts: [r.id], reason: r.label ?? undefined }))) n++
  return n
}
