/**
 * LMS L2 — delivering the curriculum to groups (docs/plan-learning-platform.md §2 L2). Server-only.
 *
 * - Which curriculum version a group reads: the one pinned to it; a started group with none pinned gets the newest
 *   published version pinned (so a later version never changes a running group). advance-cycle copies the pin.
 * - Which sessions are open: lib/lms/unlock.ts (mode = group > level > company default; instructor OPEN/LOCK wins).
 * - Who manages a group's lessons: Super Admin / Admin, branch manager of that branch, the group's instructor and a
 *   confirmed substitute. Secretaries do not (owner 2026-10-09: their attendance screen stays attendance only).
 * - Students see open sessions of their groups (student view: no instructor notes / instructor-only blocks); every
 *   opening and every file is logged (LessonView). Parents see what was learned (titles + objectives), read-only.
 */

import { activeNews, releaseLock } from '@/lib/recorded/release'
import { lockMessage, type AccessState } from '@/lib/recorded/rules'
import { canSeeGroup } from '@/lib/places/server'
import { Prisma, type Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { coveredGroupIds, getTeacherByUserId, teacherCanAccessClassSection } from '@/lib/academic/teacher-scope'
import { readWork } from '@/lib/exam/rules'
import { sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { cairoDateTimeToUtc, cairoToday } from '@/lib/dates/cairo'
import { visibleTo } from '@/lib/curriculum/blocks'
import { latestForGroup, latestPublished } from '@/lib/curriculum/variants'
import { effectiveMode, sessionStates, sessionDone, isUnlockMode, type SessionState, type UnlockMode } from './unlock'
import { getLmsSettings } from './settings'
import { blockedAfter, gateMessage, gateMet, parseGate, relaxForIntensive, type GateMissing, type SessionGate } from './gate'
import { type AssignmentData } from '@/lib/assignments/rules'
import { homeworkSeed, stripHomework } from '@/lib/assignments/questions'
import { parseInteractive, stripInteractive } from '@/lib/videos/interactive'
import { parseQuiz, quizSummary } from '@/lib/quizzes/engine'
import { lessonLock, lessonsClosed } from '@/lib/fees-extra/lock'


/**
 * What a student's device may get from a lesson block (the lessons page AND the live class, security review 2, 9/12):
 * homework answers / hidden tests, quiz questions, H5P / HTML files and interactive-video answers never leave the server.
 */
export function studentSafeData(type: string, raw: Record<string, unknown>, seedKey: string, blockId: string): Record<string, unknown> {
  let data = raw
  // L3: an assignment's correct answers never reach the student's browser
  if (type === 'ASSIGNMENT') data = stripHomework(data as unknown as AssignmentData, homeworkSeed(seedKey, blockId)) as unknown as Record<string, unknown>
  // L4: a quiz's questions are only sent inside an attempt (never with the lesson)
  if (type === 'QUIZ') { const qd = parseQuiz(data); data = qd ? (quizSummary(qd) as unknown as Record<string, unknown>) : {} }
  // L5: the H5P package is played through /api/h5p (token links), never downloaded
  if (type === 'H5P') data = { height: data.height }
  // S84: the HTML file is served only through /api/h5p/[id]/html (never a direct link)
  if (type === 'HTML') data = { height: data.height, doneButton: data.doneButton !== false }
  // S75: an interactive video's right answers / explanations never reach the student (graded on the server)
  if (type === 'VIDEO' && data.interactive) { const iv = parseInteractive(data.interactive); data = { ...data, interactive: iv ? stripInteractive(iv, seedKey) : undefined } }
  return data
}

export interface Outcome<T = undefined> { ok: boolean; code?: string; message?: string; value?: T }
const fail = (code: string, message: string) => ({ ok: false, code, message })

/** Enrollment statuses that keep access to a group's lessons (finished groups stay open for revision). */
export const LESSON_ENROLLMENT_STATUSES = ['ACTIVE', 'PROMOTED', 'RETAINED', 'GRADUATED'] as const

const DAY = 86_400_000
const day = (d: Date) => d.toISOString().slice(0, 10)

// ───────────────────────── group context ─────────────────────────

async function loadGroup(groupId: string) {
  return prisma.classSection.findUnique({
    where: { id: groupId },
    select: {
      id: true, className: true, sectionName: true, campusId: true, status: true, startDate: true, currentCycleNumber: true, kind: true,
      curriculumEditionId: true, curriculumVariantId: true, lessonUnlockMode: true, levelId: true, intensive: true,
      cycleSessions: true, editionNews: true, level: { select: { id: true, name: true, numberOfSessions: true, numberOfMonths: true, pricingType: true, lessonUnlockMode: true, subject: { select: { name: true } } } },
    },
  })
}
type Group = NonNullable<Awaited<ReturnType<typeof loadGroup>>>

/** a02: the ways allowed for the curriculum session this group reaches at session number n of its current cycle (null = no rule of its own). */
export async function curriculumSessionModes(groupId: string, sessionNumber: number): Promise<unknown> {
  const g = await loadGroup(groupId)
  if (!g?.level) return null
  const edition = await resolveEdition(g)
  if (!edition) return null
  const number = (g.currentCycleNumber - 1) * sessionsPerCycle(g.level, g.cycleSessions) + sessionNumber
  return (await prisma.curriculumSession.findFirst({ where: { editionId: edition.id, number }, select: { allowedModes: true } }))?.allowedModes ?? null
}

/** The edition a group reads; pins the newest published one once the group has started. */
export async function resolveEdition(g: Group) {
  if (g.curriculumEditionId) {
    const pinned = await prisma.curriculumEdition.findUnique({ where: { id: g.curriculumEditionId } })
    if (pinned && (pinned.status === 'PUBLISHED' || pinned.status === 'ARCHIVED')) return pinned
  }
  if (!g.levelId) return null
  // a02: the group's own curriculum of the level (place / way / chosen), see lib/curriculum/variants.ts
  const latest = await latestForGroup(g)
  // S904 (owner 12/12): a recorded course has no start date — it is pinned at its first read too, so a newer version never
  // changes it by itself (its finished lessons stayed on the old version's blocks); «move everyone» upgrades it with the progress
  if (latest && (g.startDate || g.kind === 'RECORDED')) {
    await prisma.classSection.update({ where: { id: g.id }, data: { curriculumEditionId: latest.id } }).catch(() => undefined)
  }
  return latest
}

export interface GroupLessons {
  group: { id: string; kind: string; label: string; status: string; cycleNumber: number; levelId: string | null; levelName: string; courseName: string }
  edition: { id: string; number: number } | null
  /** newest published version of the level when it is newer than the group's (managers can move the group) */
  newerEdition?: { id: string; number: number } | null
  /** S906: «what's new» after the group was moved to a newer version (14 days) */
  news?: import('@/lib/recorded/release').EditionNews | null
  mode: UnlockMode
  modeSource: 'GROUP' | 'LEVEL' | 'COMPANY'
  /** what the group gets without its own choice (level or company) */
  defaultMode: UnlockMode
  perCycle: number
  range: { from: number; to: number }
  heldCount: number
  /** a02 M4: a recorded course's access; null otherwise */
  access?: { state: string; plan: string | null; endsAt: Date | null; applied: number } | null
  sessions: (SessionState & { workKind: import('@/lib/exam/rules').WorkKind; id: string; titleEn: string; titleAr: string; objectivesEn: string | null; objectivesAr: string | null; durationMin: number | null; scheduledAt: string | null; override: 'OPEN' | 'LOCKED' | null; gate: SessionGate | null; lockedReason: { en: string; ar: string } | null })[]
}

/** All curriculum sessions of a group with their open / locked state (per student when studentId is given). */
export async function groupLessons(groupId: string, opts: { studentId?: string } = {}): Promise<GroupLessons | null> {
  const g = await loadGroup(groupId)
  if (!g || !g.level) return null
  const settings = await getLmsSettings()
  const mode = effectiveMode(g.lessonUnlockMode, g.level.lessonUnlockMode, settings.unlockMode)
  const modeSource = isUnlockMode(g.lessonUnlockMode) ? 'GROUP' : isUnlockMode(g.level.lessonUnlockMode) ? 'LEVEL' : 'COMPANY'
  const perCycle = sessionsPerCycle(g.level, g.cycleSessions)
  const base = {
    group: { id: g.id, kind: g.kind, label: `${g.className} ${g.sectionName}`.trim(), status: g.status, cycleNumber: g.currentCycleNumber, levelId: g.levelId, levelName: g.level.name, courseName: g.level.subject?.name ?? '' },
    mode, modeSource, perCycle, defaultMode: effectiveMode(null, g.level.lessonUnlockMode, settings.unlockMode),
  } as const
  const edition = await resolveEdition(g)
  if (!edition) return { ...base, edition: null, range: { from: 1, to: 0 }, heldCount: 0, sessions: [] }

  const sessions = await prisma.curriculumSession.findMany({
    where: { editionId: edition.id }, orderBy: { number: 'asc' },
    select: { id: true, number: true, titleEn: true, titleAr: true, objectivesEn: true, objectivesAr: true, durationMin: true, releaseAt: true, work: true },
  })
  const today = cairoToday()
  const from = day(new Date(Date.now() - 200 * DAY))
  const to = day(new Date(Date.now() + 120 * DAY))
  const occ = (await occurrencesFor({ groupIds: [g.id] }, from < today ? from : today, to))[0]?.occurrences ?? []
  // 2-B: a RECORDED session opens on its day even with no attendance yet (watching it is what records the attendance)
  const heldCount = occ.filter((o) => o.status === 'HELD' || (o.mode === 'RECORDED' && (o.status === 'MISSING' || o.status === 'SCHEDULED') && o.date <= today)).reduce((m, o) => Math.max(m, o.sessionNumber ?? 0), 0)
  const startsByNo: Record<number, string> = {}
  for (const o of occ) {
    if (o.sessionNumber && (o.status === 'SCHEDULED' || o.status === 'HELD') && !startsByNo[o.sessionNumber]) {
      startsByNo[o.sessionNumber] = cairoDateTimeToUtc(o.date, o.time || '00:00').toISOString()
    }
  }
  const overrideRows = await prisma.lessonUnlock.findMany({ where: { classSectionId: g.id }, select: { sessionNumber: true, state: true } })
  const overrides: Record<number, 'OPEN' | 'LOCKED'> = {}
  for (const r of overrideRows) if (r.state === 'OPEN' || r.state === 'LOCKED') overrides[r.sessionNumber] = r.state

  let completed: Set<number> | undefined
  if (opts.studentId && mode === 'PREVIOUS') completed = await completedSessionNumbers(opts.studentId, edition.id)
  // 2026-10-18 per-session gates (what to finish before the next session opens) — per student
  const gateRows = await prisma.curriculumSession.findMany({ where: { editionId: edition.id, gate: { not: Prisma.DbNull } }, select: { id: true, number: true, gate: true } })
  const gates = new Map(gateRows.map((r) => [r.number, { id: r.id, gate: g.intensive ? relaxForIntensive(parseGate(r.gate)) : parseGate(r.gate) }]).filter(([, v]) => (v as { gate: unknown }).gate) as [number, { id: string; gate: SessionGate }][])
  let gateBlocked: Map<number, number> | undefined
  let studentOpened: Set<number> | undefined
  const gateMissing = new Map<number, GateMissing[]>()
  if (opts.studentId && gates.size) {
    const unmet: number[] = []
    for (const [n, v] of gates) {
      const r = await studentGateResult(opts.studentId, v.id, v.gate, settings.gateUngradedOpensAfterDays, g.id)
      if (!r.met) { unmet.push(n); gateMissing.set(n, r.missing) }
    }
    gateBlocked = blockedAfter(unmet, sessions.length)
    studentOpened = new Set((await prisma.studentLessonUnlock.findMany({ where: { classSectionId: g.id, studentId: opts.studentId }, select: { sessionNumber: true } })).map((r) => r.sessionNumber))
  }

  const states = sessionStates({
    mode, totalSessions: sessions.length, perCycle, cycleNumber: g.currentCycleNumber, heldCount,
    scheduledStarts: startsByNo, overrides, completed, gateBlocked, studentOpened, now: new Date(),
  })
  const offset = (Math.max(1, g.currentCycleNumber) - 1) * perCycle
  // a02 M4: a recorded course locks when it is not paid or the subscription ended (the progress stays)
  let access: Awaited<ReturnType<typeof import('@/lib/recorded/engine').recordedAccess>> = null
  let accessLock: { en: string; ar: string } | null = null
  if (g.kind === 'RECORDED') {
    access = await (await import('@/lib/recorded/engine')).recordedAccess(g.id)
    if (opts.studentId && access) accessLock = lockMessage(access.state as AccessState)
  }
  // S73 (owner 29/11): a recorded course may open its lessons little by little for each student
  let drip: import('@/lib/recorded/drip').DripState[] | null = null
  if (g.kind === 'RECORDED' && opts.studentId && g.levelId) {
    const course = await prisma.recordedCourse.findUnique({ where: { levelId: g.levelId }, select: { drip: true } })
    const { parseDrip, dripStates } = await import('@/lib/recorded/drip')
    const cfg = parseDrip(course?.drip)
    if (cfg) {
      const en = await prisma.studentEnrollment.findFirst({ where: { studentId: opts.studentId, classSectionId: g.id }, select: { createdAt: true } })
      const startDay = cairoToday(en?.createdAt ?? new Date())
      const doneSet = cfg.aheadIfDone ? await completedSessionNumbers(opts.studentId, edition.id) : new Set<number>()
      const holidays = cfg.skipHolidays ? new Set((await prisma.holiday.findMany({ where: { campusId: null, date: { gte: new Date(`${startDay}T00:00:00Z`) } }, select: { date: true } })).map((h) => h.date.toISOString().slice(0, 10))) : new Set<string>()
      drip = dripStates(cfg, startDay, sessions.length, new Date(), sessions.map((s) => doneSet.has(s.number)), holidays)
    }
  }
  // S905 (owner 12/12): a lesson with a release moment stays locked for STUDENTS until then (staff still see it)
  const nowAt = new Date()
  const relLock = (i: number) => (opts.studentId ? releaseLock(sessions[i].releaseAt, nowAt) : null)
  const dripLock = (i: number) => {
    const d = drip?.[i]
    if (!d || d.open) return null
    if (d.closed) return { en: 'This lesson time has ended.', ar: 'وقت الدرس ده خلص.' }
    return d.opensOn ? { en: `Opens on ${d.opensOn}.`, ar: `بيتفتح يوم ${d.opensOn}.` } : { en: 'Opens later.', ar: 'بيتفتح بعدين.' }
  }
  // fixes 15/11 (G): a locked lesson says WHEN it opens, not just «locked»
  const waitLock = (i: number, num: number): { en: string; ar: string } | null => {
    if (states[i].open) return null
    if (overrides[num] === 'LOCKED') return { en: 'The instructor locked this lesson for now.', ar: 'المدرب قافل الدرس ده دلوقتي.' }
    if (mode === 'MANUAL') return { en: 'The instructor opens it in class.', ar: 'المدرب هيفتحه في الحصة.' }
    if (mode === 'PREVIOUS') return { en: 'Finish the lesson before it first.', ar: 'خلّص الدرس اللي قبله الأول.' }
    const at = num > offset ? startsByNo[num - offset] : undefined
    if (!at) return { en: 'Opens with its session in your group.', ar: 'بيتفتح مع حصته في الجروب.' }
    const d = new Date(at)
    const en = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'Africa/Cairo' })
    const ar = d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Africa/Cairo' })
    return { en: `Opens with the session on ${en}.`, ar: `بيتفتح مع حصة ${ar}.` }
  }
  return {
    ...base,
    access,
    edition: { id: edition.id, number: edition.number },
    // S906: «what's new» after the group was moved to a newer version (14 days)
    news: activeNews(g.editionNews, nowAt),
    newerEdition: await (async () => {
      // a newer version of the SAME curriculum only
      const latest = await latestPublished(g.levelId!, edition.variantId ?? null)
      return latest && latest.number > edition.number && latest.variantId === edition.variantId ? { id: latest.id, number: latest.number } : null
    })(),
    range: { from: offset + 1, to: Math.min(sessions.length, offset + perCycle) },
    heldCount,
    sessions: sessions.map((s, i) => {
      const st = states[i]
      const blocker = st.blockedBy != null ? gates.get(st.blockedBy) : undefined
      return {
        ...s, ...st, work: undefined, workKind: readWork(s.work).kind,
        ...((accessLock || relLock(i) || dripLock(i)) && { open: false }),
        ...(drip?.[i]?.opensOn && { opensOn: drip[i].opensOn }),
        scheduledAt: s.number > offset ? startsByNo[s.number - offset] ?? null : null,
        override: overrides[s.number] ?? null,
        gate: gates.get(s.number)?.gate ?? null,
        lockedReason: accessLock ?? relLock(i) ?? dripLock(i) ?? (st.blockedBy != null ? gateMessage(st.blockedBy, gateMissing.get(st.blockedBy) ?? [], blocker?.gate ?? null) : waitLock(i, s.number)),
      }
    }),
  }
}

async function completedSessionNumbers(studentId: string, editionId: string): Promise<Set<number>> {
  const sessions = await prisma.curriculumSession.findMany({ where: { editionId }, select: { id: true, number: true } })
  const blocks = await prisma.curriculumBlock.findMany({ where: { sessionId: { in: sessions.map((s) => s.id) } }, select: { id: true, sessionId: true, audience: true } })
  const done = new Set((await prisma.lessonProgress.findMany({ where: { studentId, sessionId: { in: sessions.map((s) => s.id) } }, select: { blockId: true } })).map((p) => p.blockId))
  const out = new Set<number>()
  for (const s of sessions) {
    const visible = blocks.filter((b) => b.sessionId === s.id && visibleTo(b.audience, 'STUDENT')).map((b) => b.id)
    // a lesson with nothing in it yet never holds the next ones back (final test 14/12: a bought course stopped there)
    if (!visible.length || sessionDone(visible, done)) out.add(s.number)
  }
  return out
}

/** 2026-10-18: did this student finish what a session's gate asks (content ticks, homework, quiz)? */
export async function studentGateResult(studentId: string, sessionId: string, gate: SessionGate, ungradedOpensAfterDays: number | null, groupId?: string) {
  const blocks = await prisma.curriculumBlock.findMany({ where: { sessionId }, select: { id: true, type: true, audience: true, data: true } })
  const visible = blocks.filter((b) => visibleTo(b.audience, 'STUDENT'))
  const ids = visible.map((b) => b.id)
  const hwIds = visible.filter((b) => b.type === 'ASSIGNMENT').map((b) => b.id)
  const quizBlocks = visible.filter((b) => b.type === 'QUIZ')
  const needTicks = gate.content || !!gate.minGapHours
  const [ticks, subs, attempts] = await Promise.all([
    needTicks ? prisma.lessonProgress.findMany({ where: { studentId, blockId: { in: ids } }, select: { blockId: true, completedAt: true } }) : Promise.resolve([] as { blockId: string; completedAt: Date }[]),
    gate.homework && hwIds.length ? prisma.assignmentSubmission.findMany({ where: { studentId, blockId: { in: hwIds } }, select: { blockId: true, status: true, score: true, maxScore: true, submittedAt: true } }) : Promise.resolve([]),
    gate.quiz && quizBlocks.length ? prisma.quizAttempt.findMany({ where: { studentId, blockId: { in: quizBlocks.map((q) => q.id) } }, select: { blockId: true, status: true, score: true, maxScore: true } }) : Promise.resolve([]),
  ])
  const done = new Set(ticks.map((t) => t.blockId))
  const pctOf = (s: number | null, m: number | null) => (s != null && m ? (s / m) * 100 : null)
  // S73 (owner 29/11): the newer conditions
  const contentDone = sessionDone(ids, done)
  const contentDoneAt = contentDone && ticks.length ? new Date(Math.max(...ticks.map((t) => t.completedAt.getTime()))) : null
  let videoPct: number | null = null
  if (gate.videoPct) {
    const vids = visible.filter((b) => b.type === 'VIDEO').map((b) => b.id)
    if (vids.length) {
      const w = await prisma.videoWatch.findMany({ where: { studentId, blockId: { in: vids }, ...(groupId && { classSectionId: groupId }) }, select: { blockId: true, watchedSec: true, durationSec: true } })
      const per = vids.map((id) => { const r = w.find((x) => x.blockId === id); return r && r.durationSec ? Math.min(100, (r.watchedSec / r.durationSec) * 100) : 0 })
      videoPct = Math.round(per.reduce((a, b) => a + b, 0) / per.length)
    } else videoPct = 100 // no video in the lesson: nothing to watch
  }
  let activities: { done: boolean; pct: number | null }[] | undefined
  if (gate.activities) {
    // S75: an interactive video counts as an activity too
    const acts = visible.filter((b) => b.type === 'H5P' || b.type === 'HTML' || (b.type === 'VIDEO' && !!parseInteractive((b.data as { interactive?: unknown } | null)?.interactive))).map((b) => b.id)
    const rs = acts.length ? await prisma.h5PResult.findMany({ where: { studentId, blockId: { in: acts }, ...(groupId && { classSectionId: groupId }) }, select: { blockId: true, completed: true, score: true, maxScore: true } }) : []
    activities = acts.map((id) => { const r = rs.find((x) => x.blockId === id); return { done: !!r?.completed, pct: r ? pctOf(r.score, r.maxScore) : null } })
  }
  let daysSinceStart: number | null = null
  if (gate.daysSinceStart && groupId) {
    const en = await prisma.studentEnrollment.findFirst({ where: { studentId, classSectionId: groupId }, select: { createdAt: true } })
    daysSinceStart = en ? Math.floor((Date.now() - en.createdAt.getTime()) / 86_400_000) : 0
  }
  return gateMet(gate, {
    contentDone, contentDoneAt, videoPct, activities, daysSinceStart,
    homework: subs.map((s) => ({ status: s.status, pct: pctOf(s.score, s.maxScore), submittedAt: s.submittedAt })),
    homeworkMissing: hwIds.filter((id) => !subs.some((s) => s.blockId === id)).length,
    quizzes: quizBlocks.map((q) => {
      const mine = attempts.filter((a) => a.blockId === q.id)
      const graded = mine.filter((a) => a.status === 'GRADED').map((a) => pctOf(a.score, a.maxScore)).filter((x): x is number => x != null)
      return { bestPct: graded.length ? Math.max(...graded) : null, passMark: (q.data as { passMark?: number } | null)?.passMark ?? null, waitingReview: mine.some((a) => a.status === 'SUBMITTED') }
    }),
  }, { ungradedOpensAfterDays, now: new Date() })
}

/** Staff: students of the group held back by a session's gate (and whether the instructor may open it for them). */
export async function groupGateStatus(groupId: string, sessionNumber: number) {
  const g = await loadGroup(groupId)
  if (!g) return null
  const edition = await resolveEdition(g)
  if (!edition) return null
  const sess = await prisma.curriculumSession.findFirst({ where: { editionId: edition.id, number: sessionNumber }, select: { id: true, gate: true } })
  const gate = g.intensive ? relaxForIntensive(parseGate(sess?.gate)) : parseGate(sess?.gate)
  if (!sess || !gate) return { gate: null, students: [] }
  const settings = await getLmsSettings()
  const enr = await prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { studentId: true, student: { select: { firstName: true, lastName: true, fullNameEn: true } } } })
  const opened = new Set((await prisma.studentLessonUnlock.findMany({ where: { classSectionId: groupId, sessionNumber: sessionNumber + 1 }, select: { studentId: true } })).map((r) => r.studentId))
  const students = []
  for (const e of enr) {
    const r = await studentGateResult(e.studentId, sess.id, gate, settings.gateUngradedOpensAfterDays, groupId)
    students.push({ studentId: e.studentId, name: e.student.fullNameEn || `${e.student.firstName} ${e.student.lastName}`.trim(), met: r.met, missing: r.missing, openedByHand: opened.has(e.studentId) })
  }
  return { gate, canOpen: settings.instructorStudentUnlock, students }
}

/** Instructor opens (or takes back) one session for one student — only when the setting allows it. */
export async function setStudentLessonUnlock(groupId: string, studentId: string, sessionNumber: number, open: boolean, userId: string): Promise<Outcome> {
  if (!(await getLmsSettings()).instructorStudentUnlock) return fail('FORBIDDEN', 'Opening a lesson for one student is switched off in LMS settings')
  if (!(await studentInGroup(studentId, groupId))) return fail('NOT_FOUND', 'Student not in this group')
  if (open) await prisma.studentLessonUnlock.upsert({ where: { classSectionId_studentId_sessionNumber: { classSectionId: groupId, studentId, sessionNumber } }, create: { classSectionId: groupId, studentId, sessionNumber, byUserId: userId }, update: {} })
  else await prisma.studentLessonUnlock.deleteMany({ where: { classSectionId: groupId, studentId, sessionNumber } })
  return { ok: true }
}

// ───────────────────────── staff: manage a group's lessons ─────────────────────────

/** Super Admin / Admin, the branch manager of the group's branch, the group's instructor or a confirmed substitute. */
export async function canManageGroupLessons(user: { id: string; role: string; campusId?: string | null }, groupId: string): Promise<boolean> {
  const role = user.role as Role
  if (role === 'SUPER_ADMIN') return true
  // M0: admins and branch managers manage the groups of their places (or single groups given to them)
  if (role === 'ADMIN') return canSeeGroup(user, groupId)
  if (role === 'BRANCH_MANAGER') {
    if (!checkPermission(role, 'curriculum', 'read')) return false
    return canSeeGroup(user, groupId)
  }
  if (role === 'TEACHER') {
    const t = await getTeacherByUserId(user.id)
    if (!t) return false
    if (await teacherCanAccessClassSection(t.id, groupId)) return true
    return (await coveredGroupIds(t.id, groupId)).length > 0
  }
  return false
}

export async function setLessonOverride(groupId: string, sessionNumber: number, action: 'open' | 'lock' | 'auto', userId: string): Promise<Outcome> {
  const g = await loadGroup(groupId)
  if (!g) return fail('NOT_FOUND', 'Group not found')
  if (action === 'auto') await prisma.lessonUnlock.deleteMany({ where: { classSectionId: groupId, sessionNumber } })
  else {
    const state = action === 'open' ? 'OPEN' : 'LOCKED'
    await prisma.lessonUnlock.upsert({
      where: { classSectionId_sessionNumber: { classSectionId: groupId, sessionNumber } },
      create: { classSectionId: groupId, sessionNumber, state, byUserId: userId },
      update: { state, byUserId: userId },
    })
  }
  return { ok: true }
}

/**
 * Moves a running group to the newest published version of its level (owner 2026-10-09). Instructor open / lock and
 * group notes are by session number, so they stay. Students' ticks are carried to the matching items of the new
 * version (same session, same position and type); items that no longer exist simply have no tick.
 */
export async function moveGroupToLatest(groupId: string): Promise<Outcome<{ number: number; ticksMoved: number }>> {
  const g = await loadGroup(groupId)
  if (!g?.levelId) return fail('NOT_FOUND', 'Group not found')
  // stays inside the group's curriculum: the pinned version's one, else the one that fits the group
  const pinnedVariant = g.curriculumEditionId ? (await prisma.curriculumEdition.findUnique({ where: { id: g.curriculumEditionId }, select: { variantId: true } }))?.variantId ?? null : undefined
  const latest = pinnedVariant !== undefined ? await latestPublished(g.levelId, pinnedVariant) : await latestForGroup(g)
  if (!latest) return fail('NONE', 'This level has no published curriculum')
  if (latest.id === g.curriculumEditionId) return fail('SAME', 'The group already uses the newest version')
  let ticksMoved = 0
  await prisma.$transaction(async (tx) => {
    if (g.curriculumEditionId) {
      const key = (b: { number: number; order: number; type: string }) => `${b.number}|${b.order}|${b.type}`
      const blocksOf = async (editionId: string) => {
        const sessions = await tx.curriculumSession.findMany({ where: { editionId }, select: { id: true, number: true } })
        const blocks = await tx.curriculumBlock.findMany({ where: { sessionId: { in: sessions.map((x) => x.id) } }, select: { id: true, sessionId: true, order: true, type: true } })
        return blocks.map((b) => ({ ...b, number: sessions.find((x) => x.id === b.sessionId)!.number }))
      }
      const [oldBlocks, newBlocks] = await Promise.all([blocksOf(g.curriculumEditionId), blocksOf(latest.id)])
      const newByKey = new Map(newBlocks.map((b) => [key(b), b]))
      const oldById = new Map(oldBlocks.map((b) => [b.id, b]))
      const ticks = await tx.lessonProgress.findMany({ where: { classSectionId: groupId, blockId: { in: oldBlocks.map((b) => b.id) } } })
      for (const t of ticks) {
        const nb = newByKey.get(key(oldById.get(t.blockId)!))
        if (!nb) continue
        const exists = await tx.lessonProgress.findUnique({ where: { studentId_blockId: { studentId: t.studentId, blockId: nb.id } } })
        if (!exists) { await tx.lessonProgress.create({ data: { studentId: t.studentId, blockId: nb.id, sessionId: nb.sessionId, classSectionId: groupId, completedAt: t.completedAt } }); ticksMoved++ }
      }
    }
    await tx.classSection.update({ where: { id: groupId }, data: { curriculumEditionId: latest.id } })
  })
  return { ok: true, value: { number: latest.number, ticksMoved } }
}

export async function setGroupMode(groupId: string, mode: string | null): Promise<Outcome> {
  if (mode !== null && !isUnlockMode(mode)) return fail('INVALID', 'Unknown way of opening lessons')
  await prisma.classSection.update({ where: { id: groupId }, data: { lessonUnlockMode: mode } })
  return { ok: true }
}

/** The instructor's view of one session for a group (everything, incl. instructor notes) + group notes. */
export async function groupNotes(groupId: string, sessionNumber?: number) {
  return prisma.groupLessonNote.findMany({
    where: { classSectionId: groupId, ...(sessionNumber ? { sessionNumber } : {}) },
    orderBy: { createdAt: 'asc' },
    select: { id: true, sessionNumber: true, body: true, url: true, createdAt: true },
  })
}

// ───────────────────────── students & parents ─────────────────────────

/** The student's groups that have lessons: one per level (the newest month), active or finished. */
export async function studentLessonGroups(studentId: string) {
  const enr = await prisma.studentEnrollment.findMany({
    where: { studentId, status: { in: [...LESSON_ENROLLMENT_STATUSES] }, classSection: { levelId: { not: null } } },
    select: { classSectionId: true, classSection: { select: { id: true, levelId: true, currentCycleNumber: true, status: true, createdAt: true } } },
  })
  const byLevel = new Map<string, (typeof enr)[number]['classSection']>()
  for (const e of enr) {
    const g = e.classSection
    const cur = byLevel.get(g.levelId!)
    if (!cur || g.currentCycleNumber > cur.currentCycleNumber || (g.currentCycleNumber === cur.currentCycleNumber && g.createdAt > cur.createdAt)) byLevel.set(g.levelId!, g)
  }
  return [...byLevel.values()].sort((a, b) => (a.status === b.status ? 0 : a.status === 'ACTIVE' ? -1 : 1)).map((g) => g.id)
}

export async function studentInGroup(studentId: string, groupId: string) {
  const n = await prisma.studentEnrollment.count({ where: { studentId, classSectionId: groupId, status: { in: [...LESSON_ENROLLMENT_STATUSES] } } })
  return n > 0
}

/** "My lessons" overview for a student: groups with sessions, open state and progress. */
export async function studentLessonsOverview(studentId: string) {
  const groupIds = await studentLessonGroups(studentId)
  const lock = await lessonLock(studentId) // S960: the list itself says which courses are closed for the unpaid fee
  const out = []
  for (const id of groupIds) {
    const gl = await groupLessons(id, { studentId })
    if (!gl?.edition) continue
    const feeLocked = lock?.state === 'LOCKED' && (await lock.covers(gl.group))
    if (gl.group.kind === 'RECORDED') await (await import('@/lib/recorded/engine')).tryCertificate(studentId, id) // a timed-out or reviewed exam
    const sessionIds = gl.sessions.map((s) => s.id)
    const blocks = await prisma.curriculumBlock.findMany({ where: { sessionId: { in: sessionIds } }, select: { id: true, sessionId: true, audience: true } })
    const done = new Set((await prisma.lessonProgress.findMany({ where: { studentId, sessionId: { in: sessionIds } }, select: { blockId: true } })).map((p) => p.blockId))
    out.push({
      ...gl, feeLocked, total: gl.sessions.length, news: feeLocked ? null : gl.news,
      // owner 14/12: while the platform fee is unpaid no lesson shows at all — old or new, not even its name
      sessions: feeLocked ? [] : gl.sessions.map((s) => {
        const visible = blocks.filter((b) => b.sessionId === s.id && visibleTo(b.audience, 'STUDENT')).map((b) => b.id)
        const doneCount = visible.filter((b) => done.has(b)).length
        return { ...s, items: visible.length, done: doneCount }
      }),
    })
  }
  return out
}

export interface LessonAccess { ok: boolean; code?: string; message?: string; group?: GroupLessons; state?: GroupLessons['sessions'][number] }

/** Checks that a student may open one curriculum session through one of their groups. */
/** `door: 'OPEN'` = the lecture page itself, its quizzes and its homework (they have their own rules); every other part of an
 *  EXAM lecture opens only while the child's clock runs (S2771). */
export async function studentLessonAccess(studentId: string, groupId: string, sessionId: string, door: 'EXAM' | 'OPEN' = 'EXAM'): Promise<LessonAccess> {
  if (!(await studentInGroup(studentId, groupId))) return { ok: false, code: 'FORBIDDEN', message: 'Not your group' }
  // FIN-2: an unpaid platform fee set to "lock the learning platform" (S960: finished courses stay open for revision,
  // S962: recorded courses without this fee are never closed, S963: staff may open them for a week)
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { id: true, kind: true, status: true, levelId: true } })
  if (g && (await lessonsClosed(studentId, g))) {
    return { ok: false, code: 'FEES_UNPAID', message: 'The platform fee is not paid yet — lessons open again once it is paid. · رسوم المنصة لسه مااتدفعتش — الدروس هتفتح أول ما تتدفع.' }
  }
  const gl = await groupLessons(groupId, { studentId })
  const state = gl?.sessions.find((s) => s.id === sessionId)
  if (!gl || !state) return { ok: false, code: 'NOT_FOUND', message: 'Lesson not found' }
  if (!state.open) return { ok: false, code: 'LOCKED', message: state.lockedReason ? `${state.lockedReason.en} · ${state.lockedReason.ar}` : 'This lesson is not open yet' }
  if (door === 'EXAM') { const shut = await (await import('@/lib/exam/engine')).examDoor(studentId, sessionId, groupId); if (shut) return { ok: false, ...shut } }
  return { ok: true, group: gl, state }
}

/** Student view of an open lesson: student-visible blocks (media through the logged proxy), ticks, group notes. */
export async function studentLesson(studentId: string, groupId: string, sessionId: string) {
  const access = await studentLessonAccess(studentId, groupId, sessionId, 'OPEN')
  if (!access.ok) return access
  const s = await prisma.curriculumSession.findUnique({ where: { id: sessionId } })
  // S2771: an exam lecture is hidden until he starts it, and closed again after it (its quizzes and homework stay)
  const { examOf, examForStudent } = await import('@/lib/exam/engine')
  const { workInteractive } = await import('@/lib/exam/rules')
  const ex = await examOf(studentId, sessionId, groupId)
  const all = (await prisma.curriculumBlock.findMany({ where: { sessionId }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] })).filter((b) => visibleTo(b.audience, 'STUDENT'))
  const own = (t: string) => t === 'QUIZ' || t === 'ASSIGNMENT'
  const blocks = all
    .filter((b) => ex.state === 'NONE' || ex.state === 'RUNNING' || own(b.type))
    .map((b) => {
      const raw = (b.data ?? {}) as Record<string, unknown>
      const iv = b.type === 'VIDEO' && ex.work.kind !== 'EXPLAIN' ? parseInteractive(raw.interactive) : null
      let data = studentSafeData(b.type, iv ? { ...raw, interactive: workInteractive(iv, ex.work.kind) } : raw, studentId, b.id)
      // a02 M4: a protected video is played through /api/videos/play
      if (b.type === 'VIDEO' && (data.protected as { videoId?: string } | undefined)?.videoId) data = { ...data, videoRef: { g: groupId, s: studentId } }
      const hasMedia = !!(data.media as { publicId?: string } | undefined)?.publicId
      return {
        id: b.id, type: b.type, audience: b.audience, titleEn: b.titleEn, titleAr: b.titleAr,
        data: hasMedia ? { ...data, media: undefined, mediaUrl: `/api/lessons/media/${b.id}?g=${groupId}&s=${studentId}`, mediaFormat: (data.media as { format?: string }).format } : data,
      }
    })
  const done = (await prisma.lessonProgress.findMany({ where: { studentId, sessionId }, select: { blockId: true } })).map((p) => p.blockId)
  const open = access.group!.sessions.filter((x) => x.open)
  const i = open.findIndex((x) => x.id === sessionId)
  return {
    ok: true,
    value: {
      group: access.group!.group,
      session: { id: s!.id, number: s!.number, titleEn: s!.titleEn, titleAr: s!.titleAr, missionEn: s!.missionEn ?? null, missionAr: s!.missionAr ?? null, objectivesEn: s!.objectivesEn, objectivesAr: s!.objectivesAr, materialsEn: s!.materialsEn, materialsAr: s!.materialsAr, durationMin: s!.durationMin },
      blocks, done, workKind: ex.work.kind, exam: examForStudent(ex, all.filter((b) => !own(b.type)).length),
      notes: await groupNotes(groupId, s!.number),
      // S2748: an absent child sees the parts his group did without him (never while an exam lecture is closed)
      missed: ex.state === 'NONE' ? await (await import('@/lib/lesson-plan/links')).missedOf(studentId, groupId, sessionId).catch(() => null) : null,
      prevId: open[i - 1]?.id ?? null,
      nextId: open[i + 1]?.id ?? null,
    },
  }
}

export async function setProgress(studentId: string, groupId: string, blockId: string, done: boolean): Promise<Outcome> {
  const b = await prisma.curriculumBlock.findUnique({ where: { id: blockId }, select: { id: true, sessionId: true, audience: true, type: true, data: true } })
  if (!b || !visibleTo(b.audience, 'STUDENT')) return fail('NOT_FOUND', 'Content not found')
  const access = await studentLessonAccess(studentId, groupId, b.sessionId)
  if (!access.ok) return fail(access.code!, access.message!)
  // S75: an interactive video is done by answering its questions on the server, never by a tick
  if (b.type === 'VIDEO' && parseInteractive((b.data as { interactive?: unknown } | null)?.interactive)) return fail('VALIDATION_ERROR', 'Answer the video questions to finish it · جاوب أسئلة الفيديو علشان يخلص')
  // security review 2 (9/12): a tick never finishes graded work, and in a recorded course (finished = certificate) the
  // activities / uploaded videos finish only by doing them (a result, 90% watched) — not by a tick sent to the API
  if (done) {
    const d = (b.data ?? {}) as { protected?: { videoId?: string }; media?: { publicId?: string } }
    const tracked = b.type === 'H5P' || b.type === 'HTML' || (b.type === 'VIDEO' && (!!d.protected?.videoId || !!d.media?.publicId))
    if (b.type === 'QUIZ' || b.type === 'ASSIGNMENT' || (tracked && access.group?.group.kind === 'RECORDED')) return fail('VALIDATION_ERROR', 'This one finishes by itself when you complete it · ده بيخلص لوحده لما تعمله')
  }
  if (done) {
    await prisma.lessonProgress.upsert({
      where: { studentId_blockId: { studentId, blockId } },
      create: { studentId, blockId, sessionId: b.sessionId, classSectionId: groupId },
      update: {},
    })
  } else await prisma.lessonProgress.deleteMany({ where: { studentId, blockId } })
  if (done) (await import('@/lib/nova/learning')).novaLesson(studentId, groupId, blockId) // S2050 (once per item, a second tick gives nothing)
  if (done && access.group?.group.kind === 'RECORDED') await (await import('@/lib/recorded/engine')).tryCertificate(studentId, groupId)
  return { ok: true }
}

export async function logLessonView(row: { userId: string; studentId?: string | null; classSectionId?: string | null; sessionId: string; blockId?: string | null; kind: 'SESSION' | 'MEDIA' | 'H5P'; ip?: string | null; userAgent?: string | null }) {
  try {
    await prisma.lessonView.create({ data: { ...row, ip: row.ip?.slice(0, 64) ?? null, userAgent: row.userAgent?.slice(0, 300) ?? null } as Prisma.LessonViewUncheckedCreateInput })
  } catch (err) {
    console.error('[LESSON_VIEW_LOG]', err)
  }
}

/** Parent view: per group, the sessions already open with what was learned (titles + objectives). */
export async function parentLessonsSummary(studentId: string) {
  const groups = await studentLessonsOverview(studentId)
  const asked = await prisma.lessonQuestion.groupBy({ by: ['sessionId'], where: { studentId, status: { not: 'CLOSED' } }, _count: { _all: true } })
  return groups.map((g) => ({
    group: g.group, edition: g.edition, feeLocked: g.feeLocked,
    sessions: g.sessions.filter((s) => s.open).map((s) => ({ id: s.id, asked: asked.find((a) => a.sessionId === s.id)?._count._all ?? 0, number: s.number, titleEn: s.titleEn, titleAr: s.titleAr, objectivesEn: s.objectivesEn, objectivesAr: s.objectivesAr, items: s.items, done: s.done })),
    total: g.total,
  }))
}
