/**
 * 9-ب (owner 24/11): a FREE recorded course open to every student we have — a gift, an introduction, or a taste of a paid
 * course. Shown in «My lessons» (student and parent) without booking; the student is enrolled the first time it is opened
 * (no invoice), through the normal recorded-course enrolment, so the lessons, protected videos (watermark + device limit),
 * watch minutes, progress and reports all work the same. Rules: ./rules.ts openFits.
 */

import { prisma } from '@/lib/prisma'
import { ageOn } from '@/lib/profile/rules'
import { enrol, progressOf, RecordedError } from './engine'
import { KIND_RECORDED, openFits } from './rules'

const ids = (v: unknown): string[] | null => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null)
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
type CourseRow = Awaited<ReturnType<typeof prisma.recordedCourse.findMany>>[number]
const courseFacts = (c: CourseRow) => ({ openToAll: c.openToAll, isActive: c.isActive, oneTimePrice: num(c.oneTimePrice), subscriptionPrice: num(c.subscriptionPrice), openCampusIds: ids(c.openCampusIds), openTrackIds: ids(c.openTrackIds), openMinAge: c.openMinAge, openMaxAge: c.openMaxAge, openFrom: c.openFrom, openUntil: c.openUntil })

async function studentFacts(studentId: string) {
  const s = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, campusId: true, dateOfBirth: true, isActive: true } })
  if (!s) return null
  const enr = await prisma.studentEnrollment.findMany({
    where: { studentId, status: 'ACTIVE', classSection: { status: 'ACTIVE', kind: { not: KIND_RECORDED } } },
    select: { classSection: { select: { level: { select: { subject: { select: { trackId: true } } } } } } },
  })
  const trackIds = [...new Set(enr.map((e) => e.classSection.level?.subject?.trackId).filter((x): x is string => !!x))]
  return { active: s.isActive !== false && enr.length > 0, campusId: s.campusId, trackIds, age: s.dateOfBirth ? ageOn(s.dateOfBirth, new Date()) : null }
}

/** Open courses this student may take (not joined yet) and the ones already joined, with progress. */
export async function openCoursesFor(studentId: string) {
  const f = await studentFacts(studentId)
  if (!f) return { available: [], joined: [] }
  const courses = await prisma.recordedCourse.findMany({ where: { openToAll: true, isActive: true } })
  const levels = await prisma.level.findMany({ where: { id: { in: courses.map((c) => c.levelId) } }, select: { id: true, name: true, numberOfSessions: true, subject: { select: { name: true } } } })
  const mine = await prisma.studentEnrollment.findMany({ where: { studentId, status: 'ACTIVE', classSection: { kind: KIND_RECORDED, status: 'ACTIVE', levelId: { in: courses.map((c) => c.levelId) } } }, select: { classSectionId: true, classSection: { select: { levelId: true } } } })
  const available = []
  const joined = []
  for (const c of courses) {
    const l = levels.find((x) => x.id === c.levelId)
    const title = l ? `${l.subject?.name ?? ''} — ${l.name}` : ''
    const have = mine.find((m) => m.classSection.levelId === c.levelId)
    if (have) {
      const progress = await progressOf(studentId, have.classSectionId).catch(() => null)
      // owner «تطوير»: from half way, suggest the paid course after it (unless the student already has it)
      let upsell: { levelId: string; title: string } | null = null
      if (c.upsellLevelId && (progress?.pct ?? 0) >= 50) {
        const has = await prisma.studentEnrollment.count({ where: { studentId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never }, classSection: { levelId: c.upsellLevelId } } })
        const ul = has ? null : await prisma.level.findUnique({ where: { id: c.upsellLevelId }, select: { id: true, name: true, subject: { select: { name: true } } } })
        if (ul) upsell = { levelId: ul.id, title: `${ul.subject?.name ?? ''} — ${ul.name}` }
      }
      joined.push({ levelId: c.levelId, title, groupId: have.classSectionId, progress, upsell, until: c.openUntil })
      continue
    }
    const fits = openFits(courseFacts(c), f)
    if (fits) available.push({ levelId: c.levelId, title, lessons: l?.numberOfSessions ?? null, until: c.openUntil })
  }
  return { available, joined }
}

/** The student (or the parent) opens an open course: enrolled now, free, no invoice. */
export async function joinOpenCourse(studentId: string, levelId: string) {
  const { available, joined } = await openCoursesFor(studentId)
  const already = joined.find((j) => j.levelId === levelId)
  if (already) return { groupId: already.groupId, already: true }
  if (!available.some((a) => a.levelId === levelId)) throw new RecordedError('This course is not open for this student · الكورس ده مش مفتوح للطالب ده', 403, 'NOT_OPEN')
  const s = await prisma.student.findUnique({ where: { id: studentId }, select: { campusId: true } })
  const actor = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (!s?.campusId || !actor) throw new RecordedError('Cannot open the course now · مش قادرين نفتح الكورس دلوقتي', 409)
  const r = await enrol({ id: actor.id, role: 'SUPER_ADMIN' } as never, { studentId, campusId: s.campusId, levelId, plan: 'ONE_TIME' }, { openCourse: true })
  return { groupId: r.groupId, already: false }
}

/** Staff report: who started each open course, how far they are, and who then booked the paid course (conversion). */
export async function openCourseReport(levelId: string) {
  const course = await prisma.recordedCourse.findUnique({ where: { levelId }, select: { upsellLevelId: true } })
  const groups = await prisma.classSection.findMany({ where: { kind: KIND_RECORDED, levelId, priceOverride: 0 }, select: { id: true, createdAt: true, enrollments: { select: { studentId: true, student: { select: { firstName: true, lastName: true, registrationNumber: true, campus: { select: { name: true } } } } }, take: 1 } } })
  const out = []
  for (const g of groups) {
    const e = g.enrollments[0]
    if (!e) continue
    const p = await progressOf(e.studentId, g.id).catch(() => null)
    const booked = course?.upsellLevelId ? (await prisma.studentEnrollment.count({ where: { studentId: e.studentId, createdAt: { gte: g.createdAt }, classSection: { levelId: course.upsellLevelId } } })) > 0 : false
    out.push({ studentId: e.studentId, name: `${e.student.firstName} ${e.student.lastName}`, reg: e.student.registrationNumber, branch: e.student.campus?.name ?? '', startedAt: g.createdAt, progress: p, booked })
  }
  const started = out.length
  const finished = out.filter((r) => (r.progress?.pct ?? 0) >= 100).length
  const booked = out.filter((r) => r.booked).length
  return { started, finished, booked, conversionPct: started ? Math.round((booked / started) * 100) : 0, rows: out }
}

/**
 * Daily: tell the families of every student who may take a newly opened course (once per course). The open window and the
 * limits apply. Returns the number of students told.
 */
export async function announceOpenCourses() {
  const courses = await prisma.recordedCourse.findMany({ where: { openToAll: true, isActive: true, openAnnouncedAt: null } })
  if (!courses.length) return 0
  const students = await prisma.student.findMany({ where: { isActive: true, enrollments: { some: { status: 'ACTIVE', classSection: { status: 'ACTIVE', kind: { not: KIND_RECORDED } } } } }, select: { id: true }, take: 5000 })
  const { notifyFamilies } = await import('@/lib/notifications/events')
  let told = 0
  for (const c of courses) {
    const probe = courseFacts(c)
    if ((c.openFrom && c.openFrom > new Date()) || (c.openUntil && c.openUntil.getTime() + 86_400_000 <= Date.now())) continue // not open now: told on its first open day
    const l = await prisma.level.findUnique({ where: { id: c.levelId }, select: { name: true, subject: { select: { name: true } } } })
    const title = l ? `${l.subject?.name ?? ''} — ${l.name}` : ''
    const fit: string[] = []
    for (const s of students) { const f = await studentFacts(s.id); if (f && openFits(probe, f)) fit.push(s.id) }
    if (!fit.length) continue
    told += await notifyFamilies(fit, 'OPEN_COURSE', (s) => ({
      title: `A free course for ${s.firstName}: ${title}`, titleAr: `كورس هدية لـ ${s.firstName}: ${title}`,
      message: 'Open it from «My lessons» — no booking needed.', messageAr: 'افتحه من «دروسي» — من غير حجز.',
    }), { includeStudent: true })
    await prisma.recordedCourse.update({ where: { id: c.id }, data: { openAnnouncedAt: new Date() } })
  }
  return told
}
