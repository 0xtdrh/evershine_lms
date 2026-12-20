/**
 * Phase 3 item 10-ب (owner 28/11 + answers 4/12) — education statistics. Pure rules: ./rules.ts.
 * For the students of the person's places (an instructor: his groups; places limit everyone else), over the last N days:
 *   attendance % (present + late) · homework % (graded submissions) · quiz % (submitted attempts) · instructor rating (level results)
 * → score + tier per student, the summary, the students who need support (with why), comparisons by group / branch / instructor
 * (never for an instructor: owner — no comparison with his colleagues), levels finished and pass %.
 * The previous window of the same length gives the change. Settings: AppSetting `education.stats` (weights 0 = not counted).
 */
import { NOT_PAPER } from '@/lib/certificates/title'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { loadPlaces, type Places } from '@/lib/places/server'
import { groupWhere } from '@/lib/places/rules'
import { cleanEduSettings, monthTrend, tierOf, tierSummary, type EduSettings, type Parts, type Tier } from './rules'

const KEY = 'education.stats'
type Who = { id: string; role: string }
export type EduConfig = EduSettings & { windowDays: number }
export const eduSettings = async (): Promise<EduConfig> => {
  const raw = await getSetting<Record<string, unknown>>(KEY, {})
  const w = Math.round(Number(raw?.windowDays))
  return { ...cleanEduSettings(raw), windowDays: Number.isFinite(w) && w >= 14 && w <= 365 ? w : 60 }
}
export const saveEduSettings = (v: unknown, userId: string) => {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const w = Math.round(Number(r.windowDays))
  return setSetting(KEY, { ...cleanEduSettings(v), windowDays: Number.isFinite(w) && w >= 14 && w <= 365 ? w : 60 }, userId)
}

const pct = (got: number, max: number) => (max > 0 ? Math.round((got / max) * 100) : null)

/** The parts of each student between `from` and `to`. */
async function partsOf(enrolments: { id: string; studentId: string; classSectionId: string }[], from: Date, to: Date) {
  const studentIds = [...new Set(enrolments.map((e) => e.studentId))]
  const enrIds = enrolments.map((e) => e.id)
  const groupIds = [...new Set(enrolments.map((e) => e.classSectionId))]
  const none = ['-']
  const [att, subs, quizzes, results] = await Promise.all([
    prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId', 'status'], where: { studentEnrollmentId: { in: enrIds.length ? enrIds : none }, attendanceDate: { gte: from, lt: to } }, _count: { _all: true } }),
    prisma.assignmentSubmission.findMany({ where: { studentId: { in: studentIds.length ? studentIds : none }, classSectionId: { in: groupIds.length ? groupIds : none }, gradedAt: { gte: from, lt: to }, score: { not: null }, maxScore: { gt: 0 } }, select: { studentId: true, score: true, maxScore: true } }),
    prisma.quizAttempt.findMany({ where: { studentId: { in: studentIds.length ? studentIds : none }, classSectionId: { in: groupIds.length ? groupIds : none }, submittedAt: { gte: from, lt: to }, score: { not: null }, maxScore: { gt: 0 } }, select: { studentId: true, score: true, maxScore: true } }),
    prisma.studentLevelResult.findMany({ where: { studentEnrollment: { studentId: { in: studentIds.length ? studentIds : none } }, instructorScore: { not: null }, updatedAt: { lt: to } }, select: { instructorScore: true, updatedAt: true, studentEnrollment: { select: { studentId: true } } }, orderBy: { updatedAt: 'desc' } }),
  ])
  const enrStudent = new Map(enrolments.map((e) => [e.id, e.studentId]))
  const a = new Map<string, { n: number; p: number }>()
  for (const r of att) {
    const sid = enrStudent.get(r.studentEnrollmentId); if (!sid) continue
    const t = a.get(sid) ?? { n: 0, p: 0 }; t.n += r._count._all; if (r.status === 'PRESENT' || r.status === 'LATE') t.p += r._count._all; a.set(sid, t)
  }
  const sum = (rows: { studentId: string; score: number | null; maxScore: number | null }[]) => {
    const m = new Map<string, { g: number; x: number }>()
    for (const r of rows) { const t = m.get(r.studentId) ?? { g: 0, x: 0 }; t.g += Math.max(0, r.score ?? 0); t.x += r.maxScore ?? 0; m.set(r.studentId, t) }
    return m
  }
  const hw = sum(subs), qz = sum(quizzes)
  const rating = new Map<string, number>()
  for (const r of results) if (!rating.has(r.studentEnrollment.studentId)) rating.set(r.studentEnrollment.studentId, Number(r.instructorScore))
  const out = new Map<string, Parts>()
  for (const sid of studentIds) {
    const at = a.get(sid), h = hw.get(sid), q = qz.get(sid)
    out.set(sid, { attendance: at && at.n ? pct(at.p, at.n) : null, homework: h ? pct(h.g, h.x) : null, quiz: q ? pct(q.g, q.x) : null, rating: rating.get(sid) ?? null })
  }
  return out
}

/** S1128: partnerId = one partner's places; 'OWN' = TechNova's own branches only */
export interface EduFilters { campusId?: string | null; levelId?: string | null; groupId?: string | null; partnerId?: string | null }

async function scope(user: Who, f: EduFilters, places?: Places) {
  const p = places ?? (await loadPlaces(user))
  const groups = await prisma.classSection.findMany({
    where: { AND: [groupWhere(p), { status: 'ACTIVE' }, ...(f.campusId ? [{ campusId: f.campusId }] : []), ...(f.levelId ? [{ levelId: f.levelId }] : []), ...(f.groupId ? [{ id: f.groupId }] : []), ...(f.partnerId ? [{ campus: f.partnerId === 'OWN' ? { partnerId: null } : { partnerId: f.partnerId } }] : [])] },
    select: { id: true, className: true, sectionName: true, campusId: true, campus: { select: { name: true, partner: { select: { id: true, name: true } } } }, subjectOfferings: { where: { teacherId: { not: null } }, orderBy: { createdAt: 'desc' }, take: 1, select: { teacher: { select: { id: true, firstName: true, lastName: true, userId: true } } } } },
  })
  const enrolments = await prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', classSectionId: { in: groups.map((g) => g.id).concat('-') } }, select: { id: true, studentId: true, classSectionId: true, student: { select: { firstName: true, lastName: true, registrationNumber: true } } } })
  return { groups, enrolments }
}

/** The page. */
export async function educationStats(user: Who, f: EduFilters, places?: Places) {
  const s = await eduSettings()
  const { groups, enrolments } = await scope(user, f, places)
  const to = new Date(), from = new Date(to.getTime() - s.windowDays * 86_400_000), prevFrom = new Date(from.getTime() - s.windowDays * 86_400_000)
  const [now, before] = await Promise.all([partsOf(enrolments, from, to), partsOf(enrolments, prevFrom, from)])
  const gInfo = new Map(groups.map((g) => [g.id, g]))
  const byStudent = new Map<string, { groupId: string; name: string; reg: string }>()
  for (const e of enrolments) if (!byStudent.has(e.studentId)) byStudent.set(e.studentId, { groupId: e.classSectionId, name: `${e.student.firstName} ${e.student.lastName}`, reg: e.student.registrationNumber })
  const students = [...byStudent.entries()].map(([sid, info]) => {
    const parts = now.get(sid)!
    const t = tierOf(parts, s)
    const g = gInfo.get(info.groupId)
    return { studentId: sid, name: info.name, reg: info.reg, groupId: info.groupId, group: g ? `${g.className} ${g.sectionName}`.trim() : '—', campusId: g?.campusId ?? null, campus: g?.campus.name ?? '', partnerId: g ? (g.campus.partner?.id ?? 'OWN') : null, partner: g?.campus.partner?.name ?? 'TechNova', teacherId: g?.subjectOfferings[0]?.teacher?.id ?? null, teacher: g?.subjectOfferings[0]?.teacher ? `${g.subjectOfferings[0].teacher.firstName} ${g.subjectOfferings[0].teacher.lastName}` : '—', parts, ...t }
  })
  const prevTiers = [...byStudent.keys()].map((sid) => ({ tier: tierOf(before.get(sid)!, s).tier }))
  const compare = (key: (x: (typeof students)[number]) => { id: string | null; name: string }) => {
    const m = new Map<string, { id: string; name: string; rows: (typeof students)[number][] }>()
    for (const x of students) { const k = key(x); if (!k.id) continue; const r = m.get(k.id) ?? { id: k.id, name: k.name, rows: [] }; r.rows.push(x); m.set(k.id, r) }
    return [...m.values()].map((r) => {
      const scored = r.rows.filter((x) => x.score !== null)
      const sm = tierSummary(r.rows)
      return { id: r.id, name: r.name, students: r.rows.length, avg: scored.length ? Math.round(scored.reduce((a, x) => a + (x.score ?? 0), 0) / scored.length) : null, pctExcellent: sm.pctExcellent, pctSupport: sm.pctSupport }
    }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1))
  }
  const isTeacher = user.role === 'TEACHER'
  const results = await prisma.studentLevelResult.findMany({ where: { studentEnrollmentId: { in: enrolments.map((e) => e.id).concat('-') }, computedAt: { gte: from }, passed: { not: null } }, select: { passed: true } })
  const certs = await prisma.certificate.count({ where: { studentId: { in: [...byStudent.keys()].concat('-') }, createdAt: { gte: from }, ...NOT_PAPER } })
  const order: Record<Tier, number> = { SUPPORT: 0, NEW: 1, NORMAL: 2, EXCELLENT: 3 }
  return {
    settings: s, windowDays: s.windowDays,
    summary: tierSummary(students), before: tierSummary(prevTiers),
    students: students.sort((a, b) => order[a.tier] - order[b.tier] || (a.score ?? 0) - (b.score ?? 0)),
    byGroup: compare((x) => ({ id: x.groupId, name: x.group })),
    byCampus: isTeacher ? [] : compare((x) => ({ id: x.campusId, name: x.campus })),
    byTeacher: isTeacher ? [] : compare((x) => ({ id: x.teacherId, name: x.teacher })),
    // S1128 (owner 18/12): each partner against our own branch ('OWN' = TechNova)
    byPartner: isTeacher ? [] : compare((x) => ({ id: x.partnerId, name: x.partner })),
    finished: { levelsDecided: results.length, passedPct: results.length ? Math.round((results.filter((r) => r.passed).length / results.length) * 100) : null, certificates: certs },
  }
}

/** One student, month by month (last 6 months) — for staff (with the tier) and the parent (score + change only: owner 4/12). */
export async function studentTrend(studentId: string) {
  const s = await eduSettings()
  const enrolments = await prisma.studentEnrollment.findMany({ where: { studentId }, select: { id: true, studentId: true, classSectionId: true } })
  const months: { ym: string; score: number | null; tier: Tier }[] = []
  const now = new Date()
  for (let i = 5; i >= 0; i--) {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)), to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 1))
    const parts = (await partsOf(enrolments, from, to)).get(studentId) ?? { attendance: null, homework: null, quiz: null, rating: null }
    const t = tierOf(parts, s)
    months.push({ ym: from.toISOString().slice(0, 7), score: t.score, tier: t.tier })
  }
  const trend = monthTrend(months)
  return months.map((m, i) => ({ ...m, change: trend[i].change }))
}

/** For the automatic tasks: students who need support now (company-wide), with the group's instructor. */
export async function supportForTasks() {
  const all: Places = { all: true, campusIds: [], groupIds: [], primary: null }
  const r = await educationStats({ id: 'system', role: 'SUPER_ADMIN' }, {}, all)
  const teachers = await prisma.teacher.findMany({ where: { id: { in: r.students.map((x) => x.teacherId).filter((x): x is string => !!x) } }, select: { id: true, userId: true } })
  const userOf = new Map(teachers.map((t) => [t.id, t.userId]))
  return r.students.filter((x) => x.tier === 'SUPPORT').map((x) => ({ studentId: x.studentId, name: x.name, campusId: x.campusId, attendance: x.why.includes('ATTENDANCE'), teacherUserId: x.teacherId ? userOf.get(x.teacherId) ?? null : null }))
}

// ── owner 4/12: student rankings (team only) ──
export interface RankFilters extends EduFilters { ageFrom?: number | null; ageTo?: number | null; days?: number | null }

/** The rows every ranking sorts: score now and before, tiers, parts, the longest run without an absence (last year), stamps in the period. */
export async function rankRows(user: Who, f: RankFilters, places?: Places) {
  const s = await eduSettings()
  const days = f.days && f.days >= 14 && f.days <= 365 ? f.days : s.windowDays
  const { groups, enrolments } = await scope(user, f, places)
  const to = new Date(), from = new Date(to.getTime() - days * 86_400_000), prevFrom = new Date(from.getTime() - days * 86_400_000)
  const ids = [...new Set(enrolments.map((e) => e.studentId))]
  const people = await prisma.student.findMany({ where: { id: { in: ids.length ? ids : ['-'] } }, select: { id: true, dateOfBirth: true } })
  const age = new Map(people.map((p) => [p.id, p.dateOfBirth ? Math.floor((to.getTime() - p.dateOfBirth.getTime()) / (365.25 * 86_400_000)) : null]))
  const keep = new Set(ids.filter((id) => { const a = age.get(id); return (f.ageFrom == null || (a !== null && a !== undefined && a >= f.ageFrom)) && (f.ageTo == null || (a !== null && a !== undefined && a <= f.ageTo)) }))
  const enr = enrolments.filter((e) => keep.has(e.studentId))
  const [now, before, att, stamps] = await Promise.all([
    partsOf(enr, from, to), partsOf(enr, prevFrom, from),
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollmentId: { in: enr.map((e) => e.id).concat('-') }, attendanceDate: { gte: new Date(to.getTime() - 365 * 86_400_000) } }, select: { studentEnrollmentId: true, status: true, attendanceDate: true }, orderBy: { attendanceDate: 'asc' } }),
    prisma.studentStamp.groupBy({ by: ['studentId'], where: { studentId: { in: [...keep].concat('-') }, awardedAt: { gte: from } }, _count: { _all: true } }),
  ])
  const { longestStreak } = await import('./rankings')
  const enrStudent = new Map(enr.map((e) => [e.id, e.studentId]))
  const statuses = new Map<string, string[]>()
  for (const r of att) { const sid = enrStudent.get(r.studentEnrollmentId); if (sid) statuses.set(sid, [...(statuses.get(sid) ?? []), r.status]) }
  const stampCount = new Map(stamps.map((x) => [x.studentId, x._count._all]))
  const gInfo = new Map(groups.map((g) => [g.id, g]))
  const seen = new Set<string>()
  const rows = []
  for (const e of enr) {
    if (seen.has(e.studentId)) continue
    seen.add(e.studentId)
    const g = gInfo.get(e.classSectionId)
    const n = tierOf(now.get(e.studentId)!, s), b = tierOf(before.get(e.studentId)!, s)
    rows.push({
      studentId: e.studentId, name: `${e.student.firstName} ${e.student.lastName}`, reg: e.student.registrationNumber, age: age.get(e.studentId) ?? null,
      campusId: g?.campusId ?? null, campus: g?.campus.name ?? '', group: g ? `${g.className} ${g.sectionName}`.trim() : '—',
      score: n.score, before: b.score, tier: n.tier, tierBefore: b.tier, parts: now.get(e.studentId)!, streak: longestStreak(statuses.get(e.studentId) ?? []), stamps: stampCount.get(e.studentId) ?? 0,
    })
  }
  return { rows, days }
}
