/**
 * Final test 14/11 — ONE place that says who may open / save a group's attendance.
 *
 * - Instructors: their own groups, or the group they cover as an accepted substitute on that day.
 * - Every other staff role: only groups in their places (M0 `canSeeGroup`). J02: the roster, the Excel exports and
 *   the student-card scan used to skip this, so a branch manager could read another branch's attendance.
 * - Saving also stops when the group's month is complete (F12): the 5th session of a 4-session month is refused
 *   until staff move the group to the next month. Corrections of dates already held stay allowed.
 */

import { prisma } from '@/lib/prisma'
import { addDays, cairoToday, cairoYmd, ymdKey } from '@/lib/dates/cairo'
import { getSetting } from '@/lib/settings/app-settings'
import { errorResponse, errors } from '@/lib/api-response'
import { canSeeGroup } from '@/lib/places/server'
import { getTeacherByUserId, teacherCanAccessClassSection, teacherCoversSectionOn } from '@/lib/academic/teacher-scope'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { resolveCycleStart } from '@/lib/groups/cycle-start'
import { cycleIsFull } from './cycle-full'

type SessionUser = { id: string; role: string; campusId?: string | null }

/** null = allowed; otherwise the refusal to return. */
export async function groupAttendanceAccess(user: SessionUser, classSectionId: string, date?: string | null, academicYearId?: string) {
  if (user.role === 'TEACHER') {
    const teacher = await getTeacherByUserId(user.id)
    if (!teacher) return errors.forbidden()
    if (date && (await teacherCoversSectionOn(teacher.id, classSectionId, date))) return null
    if (!(await teacherCanAccessClassSection(teacher.id, classSectionId, academicYearId))) {
      return errors.forbidden('You are not assigned to this section · الجروب ده مش من جروباتك')
    }
    // F13 (final test 15/11): the group's own instructor whose absence that day was APPROVED does not take the session —
    // the substitute does (or it is cancelled). He could still open and save the attendance and get paid for it.
    const away = date ? await approvedAbsenceMessage(teacher.id, classSectionId, date) : null
    return away ? errorResponse('ABSENT_THAT_DAY', away, 403) : null
  }
  return (await canSeeGroup(user as never, classSectionId)) ? null : errors.forbidden()
}

/** The distinct session dates held in the group's current month (attendance + logged sessions), like sync-progress. */
async function heldDatesThisCycle(classSectionId: string, currentCycleStartDate: Date | null, startDate: Date | null) {
  const cycleStart = await resolveCycleStart(classSectionId, currentCycleStartDate, startDate)
  if (!cycleStart) return []
  const [records, logged] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { classSectionId }, attendanceDate: { gte: cycleStart } }, select: { attendanceDate: true }, distinct: ['attendanceDate'] }),
    prisma.groupSessionLog.findMany({ where: { classSectionId, status: 'HELD', sessionDate: { gte: cycleStart } }, select: { sessionDate: true } }),
  ])
  return [...new Set([...records.map((r) => r.attendanceDate.toISOString().slice(0, 10)), ...logged.map((l) => l.sessionDate.toISOString().slice(0, 10))])]
}

/** F12: the "EN · AR" reason when `date` would be one session too many for this month (only normal groups; recorded / one-to-one have their own rules). */
export async function cycleFullMessage(classSectionId: string, date: string): Promise<string | null> {
  const g = await prisma.classSection.findUnique({
    where: { id: classSectionId },
    select: { kind: true, status: true, cycleSessions: true, currentCycleStartDate: true, startDate: true, familyBilled: true, level: { select: { numberOfSessions: true, numberOfMonths: true, pricingType: true } } },
  })
  if (!g || g.kind !== 'GROUP' || g.status !== 'ACTIVE' || !g.level) return null
  // ش1 (16/12): a group the body pays for follows the school's weeks — a month with a 5th week keeps its 5th session
  if (g.familyBilled === false) return null
  const per = sessionsPerCycle(g.level, g.cycleSessions)
  const held = await heldDatesThisCycle(classSectionId, g.currentCycleStartDate, g.startDate)
  if (!cycleIsFull(held, per, date.slice(0, 10))) return null
  return `This month's ${per} sessions are done (${held.length} of ${per}). Staff move the group to the next month first, then attendance opens again · حصص الشهر ده خلصت (${held.length} من ${per}). الإدارة تنقل الجروب للشهر الجاي الأول، وبعدها الحضور يتفتح`
}

/** hunt 8/12: "EN · AR" when `date` is a NEW session before the group's current month began (corrections are fine). */
export async function earlierMonthMessage(classSectionId: string, date: string): Promise<string | null> {
  const g = await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { kind: true, status: true, currentCycleStartDate: true, startDate: true, currentCycleNumber: true } })
  // only a NEXT month's group: its earlier days belong to the previous group (a first month may record past sessions)
  if (!g || g.kind !== 'GROUP' || g.status !== 'ACTIVE' || (g.currentCycleNumber ?? 1) <= 1) return null
  const cycleStart = await resolveCycleStart(classSectionId, g.currentCycleStartDate, g.startDate)
  const day = date.slice(0, 10)
  if (!cycleStart || day >= cycleStart.toISOString().slice(0, 10)) return null
  const at = new Date(`${day}T00:00:00.000Z`)
  const [rec, log] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findFirst({ where: { attendanceDate: at, studentEnrollment: { classSectionId } }, select: { id: true } }),
    prisma.groupSessionLog.findFirst({ where: { classSectionId, sessionDate: at }, select: { id: true } }),
  ])
  if (rec || log) return null
  const from = cycleStart.toISOString().slice(0, 10)
  return `This group's month started on ${from}: a new session before that belongs to the previous month's group · شهر الجروب ده بدأ ${from}: حصة جديدة قبل كده بتتسجّل في جروب الشهر اللي فات`
}

export async function cycleFullRefusal(classSectionId: string, date: string) {
  const msg = (await cycleFullMessage(classSectionId, date)) ?? (await earlierMonthMessage(classSectionId, date))
  return msg ? errorResponse('CYCLE_FULL', msg, 409) : null
}

const CLOSED_MESSAGE = "This group's cycle is closed. Record attendance in the group of the next cycle · الشهر ده اتقفل. سجّل الحضور في جروب الشهر الجاي"
/** The group was closed before this day: its students moved on to the group of the next month. */
const closedAfter = (g: { status: string; completedAt: Date | null }, day: string) => g.status === 'COMPLETED' && !!g.completedAt && new Date(day) > g.completedAt

/**
 * Every check before a group's session is marked (one rule for the attendance screen and the Excel import):
 * who may touch the group, group waiting for its minimum, closed cycle, a day that did not come yet, the month's
 * sessions done / an earlier month. null = allowed.
 */
export async function markRefusal(user: SessionUser, classSectionId: string, activeYearId?: string, attendanceDate?: string) {
  const group = await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { status: true, completedAt: true } })
  if (!group) return errors.notFound('Group')
  const noAccess = await groupAttendanceAccess(user, classSectionId, attendanceDate, activeYearId)
  if (noAccess) return noAccess
  const blocked = await (await import('@/lib/groups/start')).attendanceBlock(classSectionId)
  if (blocked) return errorResponse('GROUP_NOT_READY', blocked, 409)
  if (attendanceDate && closedAfter(group, attendanceDate)) return errors.conflict(CLOSED_MESSAGE)
  if (attendanceDate && attendanceDate.slice(0, 10) > cairoToday()) {
    return errorResponse('FUTURE_DATE', 'This day has not come yet · اليوم ده لسه ماجاش — الحضور بيتسجّل يوم الحصة أو بعدها', 400)
  }
  const tooOld = attendanceDate ? await teacherDateRefusal(user, attendanceDate) : null
  if (tooOld) return tooOld
  return attendanceDate ? cycleFullRefusal(classSectionId, attendanceDate) : null
}

/**
 * Owner 14/11: the attendance screen says WHY before anyone fills it (group waiting for its minimum, month complete).
 * Returned with the roster; the screens show the message instead of the students.
 */
export async function attendanceNotice(classSectionId: string, date: string): Promise<{ code: 'GROUP_NOT_READY' | 'CYCLE_FULL'; message: string } | null> {
  const blocked = await (await import('@/lib/groups/start')).attendanceBlock(classSectionId)
  if (blocked) return { code: 'GROUP_NOT_READY', message: blocked }
  // a closed group: say it before anyone marks the whole list (14/12)
  const group = await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { status: true, completedAt: true } })
  if (group && closedAfter(group, date)) return { code: 'CYCLE_FULL', message: CLOSED_MESSAGE }
  const full = await cycleFullMessage(classSectionId, date)
  return full ? { code: 'CYCLE_FULL', message: full } : null
}

/** F13: "EN · AR" when this instructor's absence on `date` (whole day, or this group) was approved; null otherwise. */
export async function approvedAbsenceMessage(teacherId: string, classSectionId: string, date: string): Promise<string | null> {
  const day = new Date(`${date.slice(0, 10)}T00:00:00Z`)
  const absence = await prisma.teacherAbsence.findFirst({
    where: { teacherId, status: 'APPROVED', date: day, OR: [{ scope: 'FULL_DAY' }, { classSectionId }] },
    select: { id: true },
  })
  if (!absence) return null
  const sub = await prisma.substituteAssignment.findFirst({
    where: { classSectionId, date: day, originalTeacherId: teacherId, status: 'CONFIRMED' },
    select: { substituteTeacher: { select: { firstName: true, lastName: true } } },
  })
  const d = date.slice(0, 10)
  if (sub) {
    const name = `${sub.substituteTeacher.firstName} ${sub.substituteTeacher.lastName}`.trim()
    return `Your absence on ${d} was approved: ${name} takes this session and records its attendance · غيابك يوم ${d} اتوافق عليه: ${name} هو اللي بيدي الحصة دي ويسجّل حضورها`
  }
  return `Your absence on ${d} was approved, so you cannot record this session. Ask the office if you did teach it · غيابك يوم ${d} اتوافق عليه، فمينفعش تسجّل الحصة دي. لو انت اللي اديتها فعلًا كلّم الإدارة`
}


/** Owner 7/12: an instructor records / changes a session up to N days back (AppSetting `attendance.teacherBackDays`, default 7); the office has no limit (the change log keeps every edit). */
export const TEACHER_BACK_DAYS_DEFAULT = 7
export async function teacherBackDays(): Promise<number> {
  const s = await getSetting<{ days: number }>('attendance.teacherBackDays', { days: TEACHER_BACK_DAYS_DEFAULT })
  const n = Math.floor(Number(s?.days))
  return Number.isFinite(n) && n >= 0 && n <= 365 ? n : TEACHER_BACK_DAYS_DEFAULT
}

/** The oldest Cairo day (YYYY-MM-DD) an instructor may still record. */
export function oldestTeacherDay(days: number, at: Date = new Date()): string {
  return ymdKey(addDays(cairoYmd(at), -days))
}

/** null = allowed; an instructor saving a session older than the limit gets 403 TOO_OLD (reading stays open). */
export async function teacherDateRefusal(user: SessionUser, date: string) {
  if (user.role !== 'TEACHER') return null
  const msg = await teacherTooOldMessage(date)
  return msg ? errorResponse('TOO_OLD', msg, 403) : null
}

export async function teacherTooOldMessage(date: string): Promise<string | null> {
  const days = await teacherBackDays()
  const oldest = oldestTeacherDay(days)
  if (date.slice(0, 10) >= oldest) return null
  return `Instructors can record or change attendance up to ${days} days back (from ${oldest}). Ask the office to change an older session · المدرّب يقدر يسجّل أو يعدّل الحضور لحد ${days} أيام لورا (من ${oldest}). الحصة الأقدم الإدارة هي اللي تعدّلها`
}
