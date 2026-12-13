import { prisma } from '@/lib/prisma'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { getTeacherAssignedSectionIds } from '@/lib/academic/teacher-assignments'

export async function getTeacherByUserId(userId: string) {
  return prisma.teacher.findUnique({
    where: { userId },
    select: { id: true, campusId: true, isActive: true },
  })
}

/**
 * Resolve the teacher's current section scope: sections they're formally
 * assigned to (TeacherSectionAssignment) merged with sections where they
 * teach a course directly (SubjectOffering.teacherId). Historical/legacy
 * class and timetable rows are intentionally not authorization sources.
 */
export async function getTeacherClassSectionIds(
  teacherId: string,
  academicYearId?: string,
): Promise<string[]> {
  const year = academicYearId
    ? await prisma.academicYear.findUnique({
        where: { id: academicYearId },
        select: { id: true },
      })
    : await getActiveAcademicYear()

  if (!year) return []

  // WHY merge two sources: a TeacherSectionAssignment is the formal "class
  // teacher / access to this group" grant. A SubjectOffering.teacherId means
  // "this teacher teaches a specific course in this group" — assigned from
  // the Academic Engine's Offerings tab. Historically only the former
  // granted access, which meant a teacher assigned to teach a course still
  // couldn't see their own students' roster, mark attendance, or enter
  // grades until someone separately did the formal assignment too. Since
  // that second step is easy to forget and the failure mode (silently empty
  // lists, no error) is confusing, a direct course assignment now grants the
  // same access on its own.
  const [assignedIds, offerings] = await Promise.all([
    getTeacherAssignedSectionIds(teacherId, year.id),
    prisma.subjectOffering.findMany({
      where: { teacherId, academicYearId: year.id },
      select: { classSectionId: true },
    }),
  ])

  return Array.from(new Set([...assignedIds, ...offerings.map((o) => o.classSectionId)]))
}

export async function teacherCanAccessClassSection(
  teacherId: string,
  classSectionId: string,
  academicYearId?: string,
): Promise<boolean> {
  const allowed = await getTeacherClassSectionIds(teacherId, academicYearId)
  return allowed.includes(classSectionId)
}

/**
 * 2026-10-25 (live test): a substitute could not open the group he covers. True when the teacher has an
 * ACCEPTED substitute assignment for this group on this day (YYYY-MM-DD or a Date) — access for that day only.
 */
export async function teacherCoversSectionOn(teacherId: string, classSectionId: string, date: string | Date | null | undefined): Promise<boolean> {
  if (!date) return false
  const day = typeof date === 'string' ? date.slice(0, 10) : date.toISOString().slice(0, 10)
  const hit = await prisma.substituteAssignment.findFirst({
    where: { substituteTeacherId: teacherId, classSectionId, status: 'CONFIRMED', date: new Date(`${day}T00:00:00Z`) },
    select: { id: true },
  })
  return !!hit
}

/** Groups a teacher covers as a substitute between two days (accepted assignments), for the attendance list. */
export async function teacherCoveredSections(teacherId: string, fromDay: string, toDay: string) {
  return prisma.substituteAssignment.findMany({
    where: { substituteTeacherId: teacherId, status: 'CONFIRMED', date: { gte: new Date(`${fromDay}T00:00:00Z`), lte: new Date(`${toDay}T00:00:00Z`) } },
    select: { classSectionId: true, date: true },
  })
}

/** How long a substitute still sees the lessons, homework and reports of a group after the session he covered. */
export const COVER_DAYS = 14

/**
 * Groups a teacher covers NOW: accepted assignments that are coming, or at most COVER_DAYS days old (time to mark homework and
 * send the report). Final test 14/12: one covered session used to open the group's grades to him for ever.
 */
export async function coveredGroupIds(teacherId: string, groupId?: string): Promise<string[]> {
  const rows = await prisma.substituteAssignment.findMany({
    where: { substituteTeacherId: teacherId, status: 'CONFIRMED', date: { gte: new Date(Date.now() - (COVER_DAYS + 1) * 86_400_000) }, ...(groupId ? { classSectionId: groupId } : {}) },
    select: { classSectionId: true },
  })
  return [...new Set(rows.map((r) => r.classSectionId))]
}
