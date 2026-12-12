/**
 * S904–S910 (owner 12/12): the «lessons & updates» panel of a recorded course (page /dashboard/recorded → Courses).
 * - releaseSchedule: the newest published version's lessons with their release moment (S908).
 * - setRelease: give / move / clear a lesson's release moment (S905) — a setting, allowed on a published version.
 * - movePreview / moveAll: move every subscriber to the newest version at once (S904), with the summary first (S910),
 *   writing «what's new» on each moved group (S906) and telling the families.
 * - releaseDayJob: the morning of a release day, the families whose child has that lesson are told the time.
 */

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { latestPublished } from '@/lib/curriculum/variants'
import { moveGroupToLatest } from '@/lib/lms/engine'
import { notifyFamilies } from '@/lib/notifications/events'
import { RecordedError } from './engine'
import { KIND_RECORDED } from './rules'
import { cairoParts, editionDiff, isReleased, moveSummaryText, type SessionLite } from './release'

const sel = { id: true, number: true, titleEn: true, titleAr: true, releaseAt: true } as const

async function newest(levelId: string) {
  const ed = await latestPublished(levelId, null)
  if (!ed) throw new RecordedError('This level has no published curriculum yet · المستوى ده لسه مالوش منهج منشور', 400, 'NO_CURRICULUM')
  return ed
}

/** S908: the lessons of the newest published version, each with «released / comes out on … / no date». */
export async function releaseSchedule(levelId: string) {
  const ed = await newest(levelId)
  const now = new Date()
  const sessions = await prisma.curriculumSession.findMany({ where: { editionId: ed.id }, orderBy: { number: 'asc' }, select: sel })
  return {
    edition: { id: ed.id, number: ed.number },
    sessions: sessions.map((s) => ({
      id: s.id, number: s.number, titleEn: s.titleEn, titleAr: s.titleAr,
      releaseAt: s.releaseAt?.toISOString() ?? null,
      ...(s.releaseAt ? cairoParts(s.releaseAt) : { day: '', time: '' }),
      state: !s.releaseAt ? 'NONE' : isReleased(s.releaseAt, now) ? 'RELEASED' : 'WAITING',
    })),
  }
}

/** S905: a lesson's release moment (null = no date). Only lessons of a curriculum that is a recorded course. */
export async function setRelease(sessionId: string, at: Date | null) {
  const s = await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { id: true, editionId: true } })
  if (!s) throw new RecordedError('Lesson not found · الدرس مش موجود', 404, 'NOT_FOUND')
  const ed = await prisma.curriculumEdition.findUnique({ where: { id: s.editionId }, select: { levelId: true } })
  if (!ed || !(await prisma.recordedCourse.findUnique({ where: { levelId: ed.levelId }, select: { id: true } }))) {
    throw new RecordedError('This lesson is not part of a recorded course · الدرس ده مش في كورس مسجّل', 400, 'NOT_RECORDED')
  }
  if (at && at.getTime() < Date.now() - 60_000) throw new RecordedError('Choose a time that has not passed yet · اختار ميعاد لسه ماجاش', 400, 'PAST')
  await prisma.curriculumSession.update({ where: { id: sessionId }, data: { releaseAt: at } })
  return { ok: true }
}

/** The subscribers' groups that read an older version than the newest one. */
async function behindGroups(levelId: string, newestId: string) {
  return prisma.classSection.findMany({
    where: { kind: KIND_RECORDED, levelId, status: 'ACTIVE', isActive: true, curriculumEditionId: { not: null }, NOT: { curriculumEditionId: newestId } },
    select: { id: true, curriculumEditionId: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } },
  })
}

async function blocksOf(editionId: string) {
  const sessions = await prisma.curriculumSession.findMany({ where: { editionId }, select: { id: true, number: true, titleEn: true, titleAr: true } })
  const blocks = await prisma.curriculumBlock.findMany({ where: { sessionId: { in: sessions.map((x) => x.id) } }, select: { id: true, sessionId: true, order: true, type: true } })
  return { sessions, blocks: blocks.map((b) => ({ ...b, number: sessions.find((x) => x.id === b.sessionId)!.number })) }
}
const key = (b: { number: number; order: number; type: string }) => `${b.number}|${b.order}|${b.type}`

/** S910: what «move everyone» would do — counted the same way the move counts (lesson number + place + type). */
export async function movePreview(levelId: string) {
  const ed = await newest(levelId)
  const groups = await behindGroups(levelId, ed.id)
  const target = await blocksOf(ed.id)
  const newKeys = new Set(target.blocks.map(key))
  const byOld = new Map<string, Awaited<ReturnType<typeof blocksOf>>>()
  let ticksMoved = 0, removedWithProgress = 0
  const added = new Map<number, SessionLite>(), removed = new Map<number, SessionLite>()
  for (const g of groups) {
    if (!byOld.has(g.curriculumEditionId!)) byOld.set(g.curriculumEditionId!, await blocksOf(g.curriculumEditionId!))
    const old = byOld.get(g.curriculumEditionId!)!
    const d = editionDiff(old.sessions, target.sessions)
    for (const s of d.added) added.set(s.number, s)
    for (const s of d.removed) removed.set(s.number, s)
    const removedNos = new Set(d.removed.map((s) => s.number))
    const oldById = new Map(old.blocks.map((b) => [b.id, b]))
    const ticks = await prisma.lessonProgress.findMany({ where: { classSectionId: g.id, blockId: { in: old.blocks.map((b) => b.id) } }, select: { blockId: true } })
    for (const t of ticks) {
      const b = oldById.get(t.blockId)!
      if (newKeys.has(key(b))) ticksMoved++
      else if (removedNos.has(b.number)) removedWithProgress++
    }
  }
  const p = {
    groups: groups.length, students: groups.reduce((n, g) => n + g._count.enrollments, 0), ticksMoved,
    added: added.size, removed: removed.size, removedWithProgress,
  }
  return {
    edition: { id: ed.id, number: ed.number }, ...p,
    addedLessons: [...added.values()].sort((a, b) => a.number - b.number),
    removedLessons: [...removed.values()].sort((a, b) => a.number - b.number),
    text: moveSummaryText(p),
  }
}

/** S904: move every subscriber's group to the newest version; S906: write «what's new» and tell the families. */
export async function moveAll(levelId: string, opts: { notify: boolean }) {
  const ed = await newest(levelId)
  const groups = await behindGroups(levelId, ed.id)
  const target = await prisma.curriculumSession.findMany({ where: { editionId: ed.id }, select: { number: true, titleEn: true, titleAr: true } })
  const fromNumbers = new Map<string, number>()
  let moved = 0, ticksMoved = 0
  const studentsWithNews: string[] = []
  const newsOf = new Map<string, { en: string; ar: string }>()
  for (const g of groups) {
    const old = await prisma.curriculumEdition.findUnique({ where: { id: g.curriculumEditionId! }, select: { number: true } })
    const oldSessions = await prisma.curriculumSession.findMany({ where: { editionId: g.curriculumEditionId! }, select: { number: true, titleEn: true, titleAr: true } })
    const o = await moveGroupToLatest(g.id)
    if (!o.ok) continue
    moved++
    ticksMoved += o.value?.ticksMoved ?? 0
    fromNumbers.set(g.id, old?.number ?? 0)
    const added = editionDiff(oldSessions, target).added.sort((a, b) => a.number - b.number)
    if (added.length) {
      await prisma.classSection.update({ where: { id: g.id }, data: { editionNews: { at: new Date().toISOString(), from: old?.number ?? 0, to: ed.number, added } as unknown as Prisma.InputJsonValue } })
      const st = await prisma.studentEnrollment.findMany({ where: { classSectionId: g.id, status: 'ACTIVE' }, select: { studentId: true } })
      studentsWithNews.push(...st.map((x) => x.studentId))
      const names = { en: added.map((a) => a.titleEn || a.titleAr || `#${a.number}`).join(', '), ar: added.map((a) => a.titleAr || a.titleEn || `#${a.number}`).join('، ') }
      for (const x of st) newsOf.set(x.studentId, names)
    }
  }
  let told = 0
  if (opts.notify && studentsWithNews.length) {
    try {
      told = await notifyFamilies([...new Set(studentsWithNews)], 'LESSON_OPENED', (s) => ({
        title: `New lessons were added to ${s.firstName}'s course`, titleAr: `اتضافت دروس جديدة في كورس ${s.firstName}`,
        // the parent has no «My lessons» page: name the lessons and say where the CHILD opens them
        message: `New: ${newsOf.get(s.id)?.en ?? ''}. ${s.firstName} opens them from «My lessons».`,
        messageAr: `الجديد: ${newsOf.get(s.id)?.ar ?? ''}. ${s.firstName} يقدر يفتحها من «دروسي».`,
      }), { includeStudent: true })
    } catch { /* a notice never breaks the move */ }
  }
  return { moved, ticksMoved, told, edition: ed.number }
}

/** The morning of a release day: families whose child reads a version with a lesson coming out today are told the time. */
export async function releaseDayJob() {
  const today = cairoToday()
  const from = new Date(`${today}T00:00:00Z`), to = new Date(from.getTime() + 2 * 86_400_000)
  const rows = await prisma.curriculumSession.findMany({ where: { releaseAt: { gte: new Date(from.getTime() - 86_400_000), lt: to } }, select: { editionId: true, releaseAt: true, titleAr: true, titleEn: true, number: true } }).catch(() => [])
  let told = 0
  for (const r of rows) {
    if (!r.releaseAt || cairoParts(r.releaseAt).day !== today || r.releaseAt.getTime() < Date.now()) continue
    // the subscribers reading that version (a group not opened yet reads the newest one of its level)
    const ed = await prisma.curriculumEdition.findUnique({ where: { id: r.editionId }, select: { levelId: true } })
    const isNewest = ed ? (await latestPublished(ed.levelId, null))?.id === r.editionId : false
    const enr = await prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', classSection: { kind: KIND_RECORDED, status: 'ACTIVE', OR: [{ curriculumEditionId: r.editionId }, ...(isNewest && ed ? [{ curriculumEditionId: null, levelId: ed.levelId }] : [])] } }, select: { studentId: true } })
    if (!enr.length) continue
    const time = cairoParts(r.releaseAt).time
    // Arabic: «6:00 م» like the lock text (families read a 12-hour clock)
    const timeAr = r.releaseAt.toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' }).replace(/\u200f/g, '')
    try {
      told += await notifyFamilies([...new Set(enr.map((e) => e.studentId))], 'LESSON_OPENED', (s) => ({
        title: `A new lesson for ${s.firstName} comes out today at ${time}`, titleAr: `درس جديد لـ ${s.firstName} هينزل النهارده الساعة ${timeAr}`,
        message: r.titleEn || `Lesson ${r.number}`, messageAr: r.titleAr || `الدرس ${r.number}`,
      }), { includeStudent: true })
    } catch { /* never breaks the daily job */ }
  }
  return told
}
