/**
 * Schools part و — database side of ./body-teacher.ts (the body's own instructor).
 */
import { prisma } from '@/lib/prisma'
import { bodyTeacherProblem, coverCount, type LevelRef } from './body-teacher'

async function levelRef(levelId: string | null | undefined): Promise<LevelRef | null> {
  if (!levelId) return null
  const l = await prisma.level.findUnique({ where: { id: levelId }, select: { id: true, subjectId: true, subject: { select: { trackId: true } } } })
  return l ? { id: l.id, subjectId: l.subjectId, trackId: l.subject?.trackId ?? null } : null
}

/**
 * «EN · AR» reason this instructor may not teach a group at this place + level, or null. Never forced (owner: no grace period).
 * A TechNova instructor (no body) is never refused here.
 */
export async function bodyTeacherRefusal(teacherId: string, campusId: string, levelId: string | null | undefined): Promise<string | null> {
  const t = await prisma.teacher.findUnique({ where: { id: teacherId }, select: { partnerId: true } })
  if (!t?.partnerId) return null
  const [campus, quals, level] = await Promise.all([
    prisma.campus.findUnique({ where: { id: campusId }, select: { partnerId: true } }),
    prisma.teacherQualifiedSubject.findMany({ where: { teacherId }, select: { trackId: true, subjectId: true, levelId: true } }),
    levelRef(levelId),
  ])
  return bodyTeacherProblem({ partnerId: t.partnerId, quals }, { partnerId: campus?.partnerId ?? null, level })
}

/** Instructors of a body (for the partner page and the licence piece «per instructor»). */
export async function bodyTeachers(partnerId: string) {
  return prisma.teacher.findMany({ where: { partnerId }, select: { id: true, firstName: true, lastName: true, isActive: true }, orderBy: { firstName: 'asc' } })
}

/** How many of the body's own instructors taught these groups (licence «per instructor per month»). */
export async function bodyTeachersOf(groupIds: string[]): Promise<number> {
  if (!groupIds.length) return 0
  const rows = await prisma.subjectOffering.findMany({ where: { classSectionId: { in: groupIds }, teacherId: { not: null }, teacher: { partnerId: { not: null } } }, select: { teacherId: true }, distinct: ['teacherId'] })
  return rows.length
}

/**
 * S1117 (owner 18/12): how many sessions (group + day) a TechNova instructor taught in a group whose instructor is the body's
 * own teacher — «our instructor covered» (the absence option OUR_SUB), charged to the body by the deal piece PER_COVER_SESSION.
 */
export async function coveredSessionsOf(rows: { groupId: string; day: string; by: string | null }[]): Promise<number> {
  const taught = rows.filter((r) => r.by)
  if (!taught.length) return 0
  const groupIds = [...new Set(taught.map((r) => r.groupId))]
  const [offers, ours] = await Promise.all([
    prisma.subjectOffering.findMany({ where: { classSectionId: { in: groupIds }, teacher: { partnerId: { not: null } } }, select: { classSectionId: true, teacherId: true } }),
    prisma.teacher.findMany({ where: { id: { in: [...new Set(taught.map((r) => r.by as string))] }, partnerId: null }, select: { id: true } }).then((r) => new Set(r.map((t) => t.id))),
  ])
  const bodyGroups = new Set(offers.map((o) => o.classSectionId))
  return coverCount(taught, bodyGroups, ours)
}
