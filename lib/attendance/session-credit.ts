import { prisma } from '@/lib/prisma'
import { LEFT_GROUP } from '@/lib/teachers/leaving-rule'

/**
 * S2576 (night 25/12): whose session it is when attendance is saved. The pay of an instructor counts the sessions written in his
 * name (`markedByTeacherId`, unless `taughtByTeacherId` says otherwise). When the office saved the list (secretary, manager, admin)
 * the FIRST instructor of the system was written: the group's own instructor lost the session and a stranger got it.
 * Now: the one already written for that day if he really is of this group, then the saver if he is, then the confirmed
 * substitute, then the group's instructor. Nobody at all = the user's own id, which no pay counts.
 */
export interface CreditFacts {
  /** the instructor written on this group + day before */
  written: string | null
  /** the instructor record of the person saving, if he has one */
  saver: string | null
  substitute: string | null
  main: string | null
  /** instructors who had this group before */
  former: Set<string>
}
export function creditedInstructor(f: CreditFacts, userId: string): string {
  const ofGroup = (id: string | null) => !!id && (id === f.main || id === f.substitute || f.former.has(id))
  if (ofGroup(f.written)) return f.written!
  if (ofGroup(f.saver)) return f.saver!
  return f.substitute ?? f.main ?? f.saver ?? userId
}

/** The groups among these that this instructor was once given (written when he was assigned, or when he left). */
export async function groupsHeHad(teacherId: string, groupIds: string[]): Promise<Set<string>> {
  if (!groupIds.length) return new Set()
  const offerings = await prisma.subjectOffering.findMany({ where: { classSectionId: { in: groupIds } }, select: { id: true, classSectionId: true } })
  const groupOf = new Map(offerings.map((o) => [o.id, o.classSectionId]))
  const rows = await prisma.auditLog.findMany({
    where: { OR: [{ entityType: 'ClassSection', entityId: { in: groupIds }, action: LEFT_GROUP }, { entityType: 'SubjectOffering', entityId: { in: [...groupOf.keys()] } }] },
    select: { entityType: true, entityId: true, changes: true },
  })
  const his = rows.filter((r) => (r.changes as { teacherId?: string } | null)?.teacherId === teacherId)
  return new Set(his.map((r) => (r.entityType === 'ClassSection' ? r.entityId : groupOf.get(r.entityId))).filter((x): x is string => !!x))
}

/** The instructor to write on an attendance record of this group and day (YYYY-MM-DD). */
export async function creditFor(userId: string, groupId: string, day: string): Promise<string> {
  const date = new Date(`${day.slice(0, 10)}T00:00:00.000Z`)
  const [saver, main, sub, before] = await Promise.all([
    prisma.teacher.findUnique({ where: { userId }, select: { id: true } }),
    prisma.subjectOffering.findFirst({ where: { classSectionId: groupId, teacherId: { not: null } }, orderBy: { createdAt: 'desc' }, select: { teacherId: true } }),
    prisma.substituteAssignment.findFirst({ where: { classSectionId: groupId, date, status: 'CONFIRMED' }, select: { substituteTeacherId: true } }),
    prisma.enrollmentAttendanceRecord.findFirst({ where: { attendanceDate: date, studentEnrollment: { classSectionId: groupId } }, orderBy: { createdAt: 'asc' }, select: { markedByTeacherId: true } }),
  ])
  const f: CreditFacts = { written: before?.markedByTeacherId ?? null, saver: saver?.id ?? null, substitute: sub?.substituteTeacherId ?? null, main: main?.teacherId ?? null, former: new Set() }
  if (f.written && f.written !== f.main && f.written !== f.substitute && (await groupsHeHad(f.written, [groupId])).size) f.former.add(f.written)
  return creditedInstructor(f, userId)
}

/** For a file of many groups and days: each pair is asked once. */
export function creditCache(userId: string) {
  const seen = new Map<string, Promise<string>>()
  return (groupId: string, day: string) => {
    const k = `${groupId}|${day}`
    if (!seen.has(k)) seen.set(k, creditFor(userId, groupId, day))
    return seen.get(k)!
  }
}
