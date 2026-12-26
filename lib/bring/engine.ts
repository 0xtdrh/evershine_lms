/**
 * S2403 «what to bring» — engine. Notes per track / course / level / session (BringNote); the family sees the one that
 * applies to the session (pure lib/bring/rules.ts), else the general register text. Server-only.
 */
import { prisma } from '@/lib/prisma'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { levelSessionNo, pickBring, type BringNoteRow, type BringText, type bringSaveSchema } from './rules'
import type { z } from 'zod'

export class BringError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const SELECT = { scope: true, refId: true, sessionNo: true, textAr: true, textEn: true } as const

/** Every note of one track (with its courses and levels) or one course (with its levels). */
export async function notesOf(kind: 'TRACK' | 'COURSE', id: string): Promise<BringNoteRow[]> {
  const courses = await prisma.academicSubject.findMany({ where: kind === 'TRACK' ? { trackId: id } : { id }, select: { id: true, trackId: true, levels: { select: { id: true } } } })
  const ids = [...(kind === 'TRACK' ? [id] : courses.map((c) => c.trackId).filter((x): x is string => !!x)), ...courses.map((c) => c.id), ...courses.flatMap((c) => c.levels.map((l) => l.id))]
  if (!ids.length) return []
  return prisma.bringNote.findMany({ where: { refId: { in: [...new Set(ids)] } }, select: SELECT })
}

/** Writes one note; an empty text removes it. Checks that what it points at exists (and the session number fits the level). */
export async function saveNote(v: z.infer<typeof bringSaveSchema>, userId: string) {
  if (v.scope === 'TRACK' && !(await prisma.track.findUnique({ where: { id: v.refId }, select: { id: true } }))) throw new BringError('NOT_FOUND', 'Track not found · المسار مش موجود', 404)
  if (v.scope === 'COURSE' && !(await prisma.academicSubject.findUnique({ where: { id: v.refId }, select: { id: true } }))) throw new BringError('NOT_FOUND', 'Course not found · الكورس مش موجود', 404)
  if (v.scope === 'LEVEL' || v.scope === 'SESSION') {
    const l = await prisma.level.findUnique({ where: { id: v.refId }, select: { numberOfSessions: true } })
    if (!l) throw new BringError('NOT_FOUND', 'Level not found · المستوى مش موجود', 404)
    if (v.scope === 'SESSION' && v.sessionNo > Math.max(1, l.numberOfSessions)) throw new BringError('BAD_SESSION', `This level has ${l.numberOfSessions} sessions · المستوى ده فيه ${l.numberOfSessions} حصص بس`)
  }
  const key = { scope_refId_sessionNo: { scope: v.scope, refId: v.refId, sessionNo: v.sessionNo } }
  if (!v.textAr && !v.textEn) {
    await prisma.bringNote.deleteMany({ where: { scope: v.scope, refId: v.refId, sessionNo: v.sessionNo } })
    return null
  }
  return prisma.bringNote.upsert({
    where: key,
    create: { scope: v.scope, refId: v.refId, sessionNo: v.sessionNo, textAr: v.textAr || v.textEn, textEn: v.textEn, updatedById: userId },
    update: { textAr: v.textAr || v.textEn, textEn: v.textEn, updatedById: userId },
    select: SELECT,
  })
}

/**
 * The note for given sessions of groups: `sessionInCycle` = the session's number in the group's current cycle (null = only
 * level / course / track notes). Groups with nothing of their own get null (the caller shows the general text, or nothing).
 */
export async function bringFor(items: { groupId: string; sessionInCycle: number | null }[]): Promise<Map<string, BringText | null>> {
  const out = new Map<string, BringText | null>()
  const ids = [...new Set(items.map((i) => i.groupId))]
  if (!ids.length) return out
  const groups = await prisma.classSection.findMany({
    where: { id: { in: ids } },
    select: { id: true, levelId: true, currentCycleNumber: true, cycleSessions: true, level: { select: { subjectId: true, numberOfSessions: true, numberOfMonths: true, pricingType: true, subject: { select: { trackId: true } } } } },
  })
  const refs = new Set<string>()
  for (const g of groups) { if (g.levelId) refs.add(g.levelId); if (g.level) { refs.add(g.level.subjectId); if (g.level.subject?.trackId) refs.add(g.level.subject.trackId) } }
  const notes = refs.size ? await prisma.bringNote.findMany({ where: { refId: { in: [...refs] } }, select: SELECT }) : []
  for (const i of items) {
    const g = groups.find((x) => x.id === i.groupId)
    if (!g?.level) { out.set(`${i.groupId}|${i.sessionInCycle ?? 0}`, null); continue }
    const no = i.sessionInCycle ? levelSessionNo(g.currentCycleNumber, sessionsPerCycle(g.level, g.cycleSessions), i.sessionInCycle) : null
    out.set(`${i.groupId}|${i.sessionInCycle ?? 0}`, pickBring(notes, { trackId: g.level.subject?.trackId, courseId: g.level.subjectId, levelId: g.levelId, sessionNo: no }))
  }
  return out
}
export const bringKey = (groupId: string, sessionInCycle: number | null) => `${groupId}|${sessionInCycle ?? 0}`
