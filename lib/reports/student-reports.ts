/**
 * Phase C reports (docs/design-phase-c.md), built automatically from data we
 * already have — no extra work for instructors:
 *  - MONTHLY report per finished group (= month): attendance session by session,
 *    perfect attendance, the student's session ratings, the result if any.
 *    Skipped when the level is only one month long (the level report covers it).
 *  - LEVEL report when the level's result is in: attendance of every month of
 *    the level, result + instructor feedback, certificate, recommendation.
 * R2 (2026-10-11): the `lms` part adds homework, quizzes, stars, projects, the instructor's words and the skills
 * chart (lib/reports/lms-summary.ts); the level report offers "book the next level" (lib/reports/next-level.ts).
 * Server-only.
 */

import { prisma } from '@/lib/prisma'
import { sessionsPerCycle, cyclesInLevel } from '@/lib/groups/cycle-rules'
import { studentAttendanceTimeline, type GroupAttendance } from '@/lib/attendance/timeline'
import { attendanceStats } from '@/lib/attendance/timeline-calc'
import { lmsLevelSummary, lmsMonthSummary } from './lms-summary'
import { nextLevelWishState } from './next-level'

export interface ReportEntry { kind: 'MONTHLY' | 'LEVEL'; classSectionId: string; title: string; subtitle: string; date: string | null }

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null)

/** Reports available for a student, newest first. */
export async function listReports(studentId: string): Promise<ReportEntry[]> {
  const { groups } = await studentAttendanceTimeline(studentId, { limit: 60 })
  const out: ReportEntry[] = []
  for (const g of groups) {
    if (g.finished && g.cyclesInLevel > 1 && g.sessions.length) {
      out.push({ kind: 'MONTHLY', classSectionId: g.classSectionId, title: `${g.course ?? g.group} · ${g.level ?? ''} — month ${g.cycleNumber}`, subtitle: g.group, date: g.sessions[g.sessions.length - 1]?.date ?? null })
    }
  }
  const results = await prisma.studentLevelResult.findMany({
    where: { passed: { not: null }, studentEnrollment: { studentId } },
    select: {
      updatedAt: true,
      studentEnrollment: { select: { classSectionId: true, classSection: { select: { className: true, sectionName: true, currentCycleNumber: true, level: { select: { name: true, numberOfMonths: true, numberOfSessions: true, pricingType: true, subject: { select: { name: true } } } } } } } },
    },
    orderBy: { updatedAt: 'desc' },
  })
  for (const r of results) {
    const cs = r.studentEnrollment.classSection
    if (!cs.level || cs.currentCycleNumber < cyclesInLevel(cs.level)) continue // a mid-level result is shown in the monthly report
    out.push({ kind: 'LEVEL', classSectionId: r.studentEnrollment.classSectionId, title: `${cs.level.subject?.name ?? ''} · ${cs.level.name} — level report`, subtitle: `${cs.className} ${cs.sectionName}`.trim(), date: r.updatedAt.toISOString().slice(0, 10) })
  }
  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}

async function studentHeader(studentId: string) {
  const s = await prisma.student.findUnique({
    where: { id: studentId },
    select: { firstName: true, lastName: true, registrationNumber: true, campus: { select: { name: true } } },
  })
  return s ? { name: `${s.firstName} ${s.lastName}`, registrationNumber: s.registrationNumber, campus: s.campus?.name ?? '' } : null
}

async function resultFor(studentId: string, classSectionId: string) {
  const r = await prisma.studentLevelResult.findFirst({
    where: { studentEnrollment: { studentId, classSectionId } },
    select: { id: true, homeworkScore: true, taskScore: true, instructorScore: true, projectScore: true, mcqScore: true, finalScore: true, passed: true, instructorFeedback: true, homeworkSource: true },
  })
  if (!r) return null
  const cert = await prisma.certificate.findUnique({ where: { levelResultId: r.id }, select: { certificateNumber: true, isRevealed: true } })
  return { ...r, certificate: cert?.isRevealed ? cert.certificateNumber : null }
}

async function faces(studentId: string, groupIds: string[]) {
  const rows = await prisma.sessionFeedback.findMany({ where: { studentId, classSectionId: { in: groupIds } }, select: { rating: true } })
  return { average: avg(rows.map((r) => r.rating)), count: rows.length, outOf: 4 }
}

export async function monthlyReport(studentId: string, classSectionId: string) {
  const [student, timeline] = await Promise.all([studentHeader(studentId), studentAttendanceTimeline(studentId, { groupIds: [classSectionId] })])
  const g = timeline.groups[0]
  if (!student || !g) return null
  return {
    kind: 'MONTHLY' as const,
    student,
    group: summaryOf(g),
    sessions: g.sessions,
    stats: g.stats,
    perfect: g.perfect,
    sessionRatings: await faces(studentId, [classSectionId]),
    result: await resultFor(studentId, classSectionId),
    lms: await lmsMonthSummary(studentId, classSectionId, (await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { level: { select: { subjectId: true } } } }))?.level?.subjectId),
    events: await eventsBetween(studentId, g.sessions),
    play: await playBetween(studentId, g.sessions),
  }
}

/** S2764: Nova and the brain gym in the same report, so a family gets one report a month. */
async function playBetween(studentId: string, sessions: { date: string }[]) {
  const days = sessions.map((s) => s.date.slice(0, 10)).sort(), from = days[0], to = days[days.length - 1]
  if (!from) return null
  const { childCard } = await import('@/lib/nova/engine')
  const [plays, xp, card] = await Promise.all([
    prisma.dailyPlay.findMany({ where: { studentId, flag: null, day: { gte: from, lte: to } }, select: { day: true, correct: true } }),
    prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null, day: { gte: from, lte: to } }, _sum: { xp: true } }), childCard(studentId, 'PARENT').catch(() => null),
  ])
  const gym = plays.length ? { days: new Set(plays.map((p) => p.day)).size, pct: Math.round((plays.filter((p) => p.correct).length / plays.length) * 100) } : null
  const nova = card && (card.rank || card.xp !== null) ? { points: card.xp === null ? null : xp._sum.xp ?? 0, rankAr: card.rank?.nameAr ?? null, rankEn: card.rank?.nameEn ?? null } : null
  // what is needed from home: homework still open + the skills the brain gym works on next
  const open = await import('@/lib/assignments/engine').then((m) => m.studentAssignments(studentId)).then((l) => (l as { items: { status: string }[] }[]).reduce((t, x) => t + x.items.filter((i) => ['TODO', 'DRAFT', 'RETURNED'].includes(i.status)).length, 0)).catch(() => 0)
  const focus = gym ? await import('@/lib/daily/insights').then((m) => m.monthlyReport(studentId, to.slice(0, 7))).then((r) => r.focusNames).catch(() => []) : []
  return gym || nova || open ? { gym, nova, needs: { homework: open, focusEn: focus.map((x) => x[0]), focusAr: focus.map((x) => x[1]) } } : null
}

/** S1294: the events the child came to between the first and the last session of the report. */
async function eventsBetween(studentId: string, sessions: { date: string }[]) {
  const days = sessions.map((s) => s.date.slice(0, 10)).sort()
  if (!days.length) return []
  return (await import('@/lib/events/after')).eventsOf(studentId, days[0], days[days.length - 1])
}

const summaryOf = (g: GroupAttendance) => ({ id: g.classSectionId, label: g.group, course: g.course, level: g.level, cycleNumber: g.cycleNumber, cyclesInLevel: g.cyclesInLevel, finished: g.finished })

export async function levelReport(studentId: string, classSectionId: string) {
  const group = await prisma.classSection.findUnique({
    where: { id: classSectionId },
    select: { levelId: true, level: { select: { id: true, name: true, order: true, subjectId: true, numberOfSessions: true, numberOfMonths: true, pricingType: true, subject: { select: { name: true } } } } },
  })
  if (!group?.level) return null
  const level = group.level
  const levelGroups = (await prisma.studentEnrollment.findMany({ where: { studentId, classSection: { levelId: level.id } }, select: { classSectionId: true } })).map((e) => e.classSectionId)
  const [student, timeline, result, next] = await Promise.all([
    studentHeader(studentId),
    studentAttendanceTimeline(studentId, { groupIds: levelGroups }),
    resultFor(studentId, classSectionId),
    prisma.level.findFirst({ where: { subjectId: level.subjectId, order: { gt: level.order } }, orderBy: { order: 'asc' }, select: { name: true } }),
  ])
  if (!student) return null
  const months = [...timeline.groups].sort((a, b) => a.cycleNumber - b.cycleNumber)
  const all = attendanceStats(months.flatMap((m) => m.sessions.map((s) => s.status)))
  const passed = result?.passed
  return {
    kind: 'LEVEL' as const,
    student,
    course: level.subject?.name ?? null,
    level: level.name,
    sessionsInLevel: level.numberOfSessions,
    perMonth: sessionsPerCycle(level),
    months: months.map((m) => ({ ...summaryOf(m), stats: m.stats, perfect: m.perfect, sessions: m.sessions })),
    stats: all,
    sessionRatings: await faces(studentId, levelGroups),
    result,
    recommendation: passed == null ? null : passed
      ? { action: 'NEXT_LEVEL' as const, text: next ? `Ready for ${next.name}.` : 'Level completed — ready for the next course.', textAr: next ? `جاهز لـ ${next.name}.` : 'خلّص المستوى — جاهز للكورس اللي بعده.' }
      : { action: 'REPEAT' as const, text: `We recommend repeating ${level.name} to strengthen the basics.`, textAr: `ننصح بإعادة ${level.name} علشان الأساسيات تثبت.` },
    lms: await lmsLevelSummary(studentId, levelGroups, level.subjectId),
    events: await eventsBetween(studentId, months.flatMap((m) => m.sessions)),
    nextLevel: passed ? await nextLevelWishState(studentId, classSectionId) : null,
  }
}
