/**
 * Item 10 S81 (owner 3/12) — where students stop. Pure maths: ./rules.ts (lessonFunnel, blockStops, videoRetention).
 * A level's groups in the person's places (optionally one branch), over the last N days:
 *  - lessons: who opened each lesson (LessonView SESSION) and who finished all its student parts (LessonProgress);
 *    lessons of other versions of the curriculum are matched by their number
 *  - parts of one lesson (the newest published version): reached / finished / stopped %, flagged ≥ 40% with 5+ students
 *  - one video: watched per minute + where the ones who did not finish stopped (VideoWatch)
 * Who: the owner / admins / branch managers (learning_followup:approve) and the curriculum team (curriculum:update).
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { loadPlaces, type Places } from '@/lib/places/server'
import { groupWhere } from '@/lib/places/rules'
import { blockStops, lessonFunnel, videoRetention, type BlockStop } from './rules'

type Who = { id: string; role: string }
export const canSeeExits = (u: Who) => checkPermission(u.role as never, 'learning_followup', 'approve') || checkPermission(u.role as never, 'curriculum', 'update')

const STUDENT_PARTS = { audience: { not: 'INSTRUCTOR' } }

async function levelGroups(levelId: string, p: Places, campusId?: string | null) {
  return prisma.classSection.findMany({ where: { AND: [{ levelId }, groupWhere(p), ...(campusId ? [{ campusId }] : [])] }, select: { id: true, curriculumEditionId: true } })
}

/** The newest published version of the level (main curriculum first). */
async function newestEdition(levelId: string) {
  return (await prisma.curriculumEdition.findFirst({ where: { levelId, status: 'PUBLISHED', variantId: null }, orderBy: { number: 'desc' }, select: { id: true } }))
    ?? (await prisma.curriculumEdition.findFirst({ where: { levelId, status: 'PUBLISHED' }, orderBy: { number: 'desc' }, select: { id: true } }))
}

/** Levels that have a published curriculum and a group the person sees (for the picker). */
export async function exitLevels(user: Who) {
  const p = await loadPlaces(user)
  const eds = await prisma.curriculumEdition.findMany({ where: { status: { in: ['PUBLISHED', 'ARCHIVED'] } }, select: { levelId: true }, distinct: ['levelId'] })
  const used = await prisma.classSection.findMany({ where: { AND: [{ levelId: { in: eds.map((e) => e.levelId) } }, groupWhere(p)] }, select: { levelId: true }, distinct: ['levelId'] })
  const levels = await prisma.level.findMany({ where: { id: { in: used.map((g) => g.levelId!).filter(Boolean) } }, select: { id: true, name: true, subject: { select: { name: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] })
  return levels.map((l) => ({ id: l.id, label: `${l.subject.name} — ${l.name}` }))
}

/** Lesson funnel + (for one lesson) its parts. */
export async function exitPoints(user: Who, q: { levelId: string; campusId?: string | null; days?: number; session?: number | null }, places?: Places) {
  const p = places ?? (await loadPlaces(user))
  const since = new Date(Date.now() - Math.min(Math.max(q.days ?? 90, 7), 365) * 86_400_000)
  const groups = await levelGroups(q.levelId, p, q.campusId)
  const ed = await newestEdition(q.levelId)
  if (!groups.length || !ed) return { lessons: [], parts: null, students: 0 }
  const groupIds = groups.map((g) => g.id)
  const editionIds = [...new Set([ed.id, ...groups.map((g) => g.curriculumEditionId).filter((x): x is string => !!x)])]
  const sessions = await prisma.curriculumSession.findMany({ where: { editionId: { in: editionIds } }, select: { id: true, editionId: true, number: true, titleAr: true, titleEn: true } })
  const numberOf = new Map(sessions.map((s) => [s.id, s.number]))
  const main = sessions.filter((s) => s.editionId === ed.id)
  const views = await prisma.lessonView.findMany({ where: { kind: 'SESSION', classSectionId: { in: groupIds }, studentId: { not: null }, createdAt: { gte: since } }, select: { studentId: true, sessionId: true }, distinct: ['studentId', 'sessionId'] })
  const opened = new Map<number, Set<string>>()
  for (const v of views) { const n = numberOf.get(v.sessionId); if (n !== undefined) { if (!opened.has(n)) opened.set(n, new Set()); opened.get(n)!.add(v.studentId!) } }
  // finished = every student part of the lesson done
  const blocks = await prisma.curriculumBlock.findMany({ where: { sessionId: { in: sessions.map((s) => s.id) }, ...STUDENT_PARTS }, select: { id: true, sessionId: true, order: true, type: true, titleAr: true, titleEn: true } })
  const partsOf = new Map<string, number>()
  for (const b of blocks) partsOf.set(b.sessionId, (partsOf.get(b.sessionId) ?? 0) + 1)
  const progress = await prisma.lessonProgress.groupBy({ by: ['studentId', 'sessionId'], where: { classSectionId: { in: groupIds }, completedAt: { gte: since } }, _count: { _all: true } })
  const done = new Map<number, Set<string>>()
  for (const r of progress) {
    const n = numberOf.get(r.sessionId)
    if (n === undefined || r._count._all < (partsOf.get(r.sessionId) ?? Infinity)) continue
    if (!done.has(n)) done.set(n, new Set())
    done.get(n)!.add(r.studentId)
  }
  const byNumber = (m: Map<number, Set<string>>) => new Map(main.map((s) => [s.id, m.get(s.number) ?? new Set<string>()]))
  const lessons = lessonFunnel(main.map((s) => ({ id: s.id, number: s.number, title: s.titleAr || s.titleEn || `#${s.number}` })), byNumber(opened), byNumber(done))
  let parts: { session: number; title: string; rows: (BlockStop & { video: boolean })[] } | null = null
  const pick = main.find((s) => s.number === q.session)
  if (pick) {
    const own = blocks.filter((b) => b.sessionId === pick.id)
    const prog = await prisma.lessonProgress.findMany({ where: { blockId: { in: own.map((b) => b.id) }, classSectionId: { in: groupIds }, completedAt: { gte: since } }, select: { blockId: true, studentId: true } })
    const per = new Map<string, Set<string>>()
    for (const r of prog) { if (!per.has(r.blockId)) per.set(r.blockId, new Set()); per.get(r.blockId)!.add(r.studentId) }
    const rows = blockStops(own.map((b) => ({ id: b.id, order: b.order, type: b.type, title: b.titleAr || b.titleEn || b.type })), opened.get(pick.number)?.size ?? 0, per)
    parts = { session: pick.number, title: pick.titleAr || pick.titleEn || `#${pick.number}`, rows: rows.map((r) => ({ ...r, video: r.type === 'VIDEO' })) }
  }
  const students = new Set(views.map((v) => v.studentId)).size
  return { lessons, parts, students }
}

/** One video of the level's groups: watched per minute + stop points. */
export async function videoExits(user: Who, q: { levelId: string; blockId: string; campusId?: string | null; days?: number }) {
  const p = await loadPlaces(user)
  const since = new Date(Date.now() - Math.min(Math.max(q.days ?? 90, 7), 365) * 86_400_000)
  const groups = await levelGroups(q.levelId, p, q.campusId)
  const w = await prisma.videoWatch.findMany({ where: { blockId: q.blockId, classSectionId: { in: groups.map((g) => g.id).concat('-') }, lastAt: { gte: since } }, select: { durationSec: true, ranges: true, lastPosition: true, completedAt: true } })
  return videoRetention(w.map((x) => ({ durationSec: x.durationSec, ranges: x.ranges, lastPosition: x.lastPosition, completed: !!x.completedAt })))
}

/** For the automatic tasks: parts where ≥ 40% of 5+ students stopped, every level with a running group (company-wide). */
export async function exitHotspots() {
  const out: { key: string; title: string; href: string }[] = []
  try {
    const running = await prisma.classSection.findMany({ where: { status: 'ACTIVE', levelId: { not: null } }, select: { levelId: true }, distinct: ['levelId'] })
    const all: Places = { all: true, campusIds: [], groupIds: [], primary: null }
    for (const { levelId } of running.slice(0, 60)) {
      const base = await exitPoints({ id: 'system', role: 'SUPER_ADMIN' }, { levelId: levelId!, days: 60 }, all)
      for (const l of base.lessons) {
        if (l.opened < 5) continue
        const one = await exitPoints({ id: 'system', role: 'SUPER_ADMIN' }, { levelId: levelId!, days: 60, session: l.number }, all)
        for (const b of one.parts?.rows ?? []) if (b.flag) out.push({ key: `${levelId}:${b.id}`, title: `${l.title} — ${b.title} (${b.stopPct}%)`, href: `/dashboard/learning-follow-up?tab=exits&level=${levelId}&session=${l.number}` })
      }
    }
  } catch (e) { console.error('[EXIT_HOTSPOTS]', e) }
  return out
}
