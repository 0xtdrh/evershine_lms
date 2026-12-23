/**
 * Item 10 S82 (owner 3/12) — students with lessons who stopped opening the platform. Pure rules: ./rules.ts.
 * Who: an ACTIVE enrolment in an ACTIVE group of a level that has a published curriculum (recorded, online and branch groups).
 * Last activity = the newest of: a day the student's account was used (UserActivityDay), a lesson opened (LessonView), a video
 * watched (VideoWatch); none yet = when the student joined the group.
 * Steps (days are a setting, AppSetting `followup.settings`): 1 the student, 2 the parent, 3 a task for the secretary (made by the
 * automatic tasks sweep from the rows at stage ≥ 3; it closes by itself when the student is back), 4 the branch manager.
 * Runs from the daily job. Never throws.
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { isModuleOn } from '@/lib/platform/settings'
import { managerUserIds, notifyFamilies, notifyUsers, forChild } from '@/lib/notifications/events'
import { loadPlaces, type Places } from '@/lib/places/server'
import { studentWhere } from '@/lib/places/rules'
import { cleanFollowUpSettings, daysSince, decide, dueStage, type FollowUpSettings } from './rules'

const KEY = 'followup.settings'
export const followUpSettings = async (): Promise<FollowUpSettings> => cleanFollowUpSettings(await getSetting<unknown>(KEY, {}))
export const saveFollowUpSettings = (v: unknown, userId: string) => setSetting(KEY, cleanFollowUpSettings(v), userId)

type Who = { id: string; role: string }

/** Students who have lessons now: studentId → { campusId, userId, joined (newest enrolment in such a group), groupId }. */
async function studentsWithLessons() {
  const published = await prisma.curriculumEdition.findMany({ where: { status: 'PUBLISHED' }, select: { levelId: true }, distinct: ['levelId'] })
  const levels = published.map((e) => e.levelId)
  const rows = await prisma.studentEnrollment.findMany({
    where: { status: 'ACTIVE', classSection: { status: 'ACTIVE', familyMessages: true /* ش1 16/12 */, OR: [{ curriculumEditionId: { not: null } }, { levelId: { in: levels.length ? levels : ['-'] } }] }, student: { user: { isActive: true } } },
    select: { studentId: true, createdAt: true, classSectionId: true, student: { select: { campusId: true, userId: true } } },
  })
  const out = new Map<string, { campusId: string; userId: string; joined: Date; groupId: string }>()
  for (const r of rows) {
    const had = out.get(r.studentId)
    if (!had || r.createdAt > had.joined) out.set(r.studentId, { campusId: r.student.campusId, userId: r.student.userId, joined: r.createdAt, groupId: r.classSectionId })
  }
  return out
}

/** Newest activity per student (account days, lessons opened, videos watched, quizzes, live lessons, brain gym). */
async function lastActivity(students: Map<string, { userId: string; joined: Date }>) {
  const ids = [...students.keys()]
  const users = [...students.values()].map((s) => s.userId)
  const out = new Map<string, Date>()
  const take = (sid: string, d: Date | null | undefined) => { if (d && (!out.has(sid) || d > out.get(sid)!)) out.set(sid, d) }
  const byUser = new Map([...students.entries()].map(([sid, s]) => [s.userId, sid]))
  for (let i = 0; i < ids.length; i += 1000) {
    const sIds = ids.slice(i, i + 1000), uIds = users.slice(i, i + 1000)
    const [days, views, watches, quizzes, lives, plays] = await Promise.all([
      prisma.userActivityDay.groupBy({ by: ['userId'], where: { userId: { in: uIds } }, _max: { lastAt: true } }),
      prisma.lessonView.groupBy({ by: ['studentId'], where: { studentId: { in: sIds } }, _max: { createdAt: true } }),
      prisma.videoWatch.groupBy({ by: ['studentId'], where: { studentId: { in: sIds } }, _max: { lastAt: true } }),
      // S2052: a quiz, a live lesson (joined by code on a shared device) or the brain gym (often played from the parent's
      // account) is activity too — the child must not be chased as «quiet» for it
      prisma.quizAttempt.groupBy({ by: ['studentId'], where: { studentId: { in: sIds } }, _max: { startedAt: true } }),
      prisma.liveJoin.groupBy({ by: ['studentId'], where: { studentId: { in: sIds } }, _max: { joinedAt: true } }),
      prisma.dailyPlay.groupBy({ by: ['studentId'], where: { studentId: { in: sIds } }, _max: { createdAt: true } }),
    ])
    for (const d of days) { const sid = byUser.get(d.userId); if (sid) take(sid, d._max.lastAt) }
    for (const v of views) if (v.studentId) take(v.studentId, v._max.createdAt)
    for (const w of watches) take(w.studentId, w._max.lastAt)
    for (const q of quizzes) take(q.studentId, q._max.startedAt)
    for (const l of lives) take(l.studentId, l._max.joinedAt)
    for (const p of plays) take(p.studentId, p._max.createdAt)
  }
  for (const [sid, s] of students) take(sid, s.joined)
  return out
}

/** The lesson the student opened last (to send them back to the same place). */
export async function lastLessonOf(studentId: string): Promise<{ sessionId: string; groupId: string; title: string; href: string } | null> {
  const v = await prisma.lessonView.findFirst({ where: { studentId, classSectionId: { not: null } }, orderBy: { createdAt: 'desc' }, select: { sessionId: true, classSectionId: true } })
  if (!v) return null
  const s = await prisma.curriculumSession.findUnique({ where: { id: v.sessionId }, select: { titleAr: true, titleEn: true } })
  return { sessionId: v.sessionId, groupId: v.classSectionId!, title: s?.titleAr || s?.titleEn || '', href: `/dashboard/my-lessons/${v.sessionId}?g=${v.classSectionId}` }
}

/** The daily sweep: one row per quiet student, each step once. */
export async function followUpSweep(now = new Date()) {
  const out = { checked: 0, student: 0, parent: 0, manager: 0, reset: 0 }
  try {
    const s = await followUpSettings()
    if (!s.on || !(await isModuleOn('lms'))) return { ...out, off: true }
    const students = await studentsWithLessons()
    const last = await lastActivity(students)
    const known = new Map((await prisma.learningFollowUp.findMany({ where: { studentId: { in: [...students.keys()] } } })).map((r) => [r.studentId, r]))
    // students who left every group with lessons: forget them (their task closes by itself)
    await prisma.learningFollowUp.deleteMany({ where: { studentId: { notIn: [...students.keys(), '-'] } } })
    for (const [sid, st] of students) {
      out.checked++
      const lastAt = last.get(sid) ?? st.joined
      const due = dueStage(daysSince(lastAt, now), s)
      const k = known.get(sid)
      const d = decide(k ? { lastActiveAt: k.lastActiveAt, stage: k.stage } : null, lastAt, due)
      if (d.reset) out.reset++
      if (!k || d.reset || d.stage !== k.stage || k.campusId !== st.campusId) {
        await prisma.learningFollowUp.upsert({ where: { studentId: sid }, create: { studentId: sid, campusId: st.campusId, lastActiveAt: lastAt, stage: d.stage, stageAt: d.stage ? now : null }, update: { campusId: st.campusId, lastActiveAt: lastAt, stage: d.stage, stageAt: d.stage !== k?.stage ? now : k?.stageAt ?? null } })
      }
      for (const step of d.send) {
        if (step === 1) {
          const lesson = await lastLessonOf(sid)
          out.student += await notifyUsers([st.userId], 'PLATFORM_INACTIVE', {
            title: 'We miss you! Carry on where you stopped', titleAr: 'وحشتنا! كمّل من مكان ما وقفت',
            message: lesson?.title ? `Your last lesson: ${lesson.title}` : 'Your lessons are waiting for you', messageAr: lesson?.title ? `آخر درس: ${lesson.title}` : 'دروسك مستنياك', relatedId: sid,
          })
        } else if (step === 2) {
          const lesson = await lastLessonOf(sid)
          out.parent += await notifyFamilies([sid], 'PLATFORM_INACTIVE', (c) => ({
            title: `${c.firstName} has not opened the lessons for ${s.days[1]} days`, titleAr: `${c.firstName} ${forChild(c, 'مادخلش', 'مادخلتش')} الدروس من ${s.days[1]} أيام`,
            message: lesson?.title ? `Last lesson: ${lesson.title}. Need help? Reply to us.` : 'Need help? Reply to us.', messageAr: lesson?.title ? `آخر درس: ${lesson.title}. محتاجين مساعدة؟ كلمونا.` : 'محتاجين مساعدة؟ كلمونا.', relatedId: sid,
          }))
        } else if (step === 4) {
          const st2 = await prisma.student.findUnique({ where: { id: sid }, select: { firstName: true, lastName: true } })
          out.manager += await notifyUsers(await managerUserIds(st.campusId), 'PLATFORM_INACTIVE_LONG', {
            title: `${st2?.firstName ?? ''} ${st2?.lastName ?? ''}: no lessons for ${s.days[3]} days`, titleAr: `${st2?.firstName ?? ''} ${st2?.lastName ?? ''}: مفيش دخول للدروس من ${s.days[3]} يوم`,
            message: 'The family was reminded and the secretary has a task', messageAr: 'العيلة اتفكّرت والسكرتيرة عندها مهمة', relatedId: sid,
          })
        }
      }
    }
  } catch (e) { console.error('[FOLLOWUP]', e) }
  return out
}

/** For the automatic tasks: students at the «task» step or later. */
export async function quietForTasks() {
  const rows = await prisma.learningFollowUp.findMany({ where: { stage: { gte: 3 } }, select: { studentId: true, campusId: true, lastActiveAt: true } })
  const names = new Map((await prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } })).map((x) => [x.id, `${x.firstName} ${x.lastName}`]))
  return rows.map((r) => ({ ...r, name: names.get(r.studentId) ?? '' }))
}

/** The list on the follow-up page (their places). */
export async function quietList(user: Who, places?: Places) {
  const p = places ?? (await loadPlaces(user))
  const s = await followUpSettings()
  const rows = await prisma.learningFollowUp.findMany({ where: { stage: { gte: 1 } }, orderBy: { lastActiveAt: 'asc' }, take: 500 })
  const students = await prisma.student.findMany({ where: { AND: [{ id: { in: rows.map((r) => r.studentId) } }, studentWhere(p)] }, select: { id: true, firstName: true, lastName: true, registrationNumber: true, campus: { select: { name: true } } } })
  const byId = new Map(students.map((x) => [x.id, x]))
  const now = new Date()
  const list = []
  for (const r of rows) {
    const st = byId.get(r.studentId)
    if (!st) continue
    const lesson = await lastLessonOf(r.studentId)
    list.push({ studentId: r.studentId, name: `${st.firstName} ${st.lastName}`, reg: st.registrationNumber, campus: st.campus?.name ?? '', days: daysSince(r.lastActiveAt, now), lastActiveAt: r.lastActiveAt, stage: r.stage, lastLesson: lesson?.title ?? null })
  }
  return { settings: s, list }
}
