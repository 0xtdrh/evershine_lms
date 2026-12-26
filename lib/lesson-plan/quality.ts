/**
 * 3-أ (S196 S197 S199 S206 S214) — the quality of the sessions: reports, comparison, the supervisor's view, preparation, sessions
 * taught without the live screen. Who: `lesson_quality` read (their places) · approve (watch a live lesson) · update (settings,
 * decide additions); an instructor = his own sessions only, never compared (a setting).
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { loadPlaces } from '@/lib/places/server'
import { groupWhere, narrow, type Places } from '@/lib/places/rules'
import { staffNames } from '@/lib/contacts/contact-log'
import { cairoDateTimeToUtc, cairoToday } from '@/lib/dates/cairo'
import { addDays } from '@/lib/periods/rules'
import { liveContent, LiveError } from '@/lib/live/engine'
import { deviceState } from '@/lib/live/rules'
import { livePlanOf, freezePlan, planFail, planView, qualitySettings } from './engine'
import { faultTable, scorePct, type Score } from './team-rules'
import { materialsAt } from './links'
import { PART_LABEL, readPlan, teamsFor, type LiveReport } from './rules'

type Who = { id: string; role: string; campusId?: string | null }
const can = (u: Who, a: 'read' | 'approve' | 'update') => checkPermission(u.role as never, 'lesson_quality', a)
const label = (g?: { className: string | null; sectionName: string | null } | null) => `${g?.className ?? ''} ${g?.sectionName ?? ''}`.trim() || '—'
export type Scope = { places: Places; own: boolean }

/** null = may not see any report. */
export async function qualityScope(user: Who, campusId?: string | null): Promise<Scope | null> {
  if (can(user, 'read')) return { places: narrow(await loadPlaces(user), campusId), own: false }
  if (user.role === 'TEACHER' && (await qualitySettings()).teacherSees) return { places: await loadPlaces(user), own: true }
  return null
}
const groupsOf = (p: Places) => prisma.classSection.findMany({ where: groupWhere(p), select: { id: true, className: true, sectionName: true, campusId: true, campus: { select: { name: true } } } })

const avg = (n: number[]) => (n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length) : null)
/** The whole screen: sessions, comparison, faults, additions, sessions without a plan. */
export async function qualityBoard(user: Who, scope: Scope, days: number) {
  const since = new Date(Date.now() - Math.min(Math.max(days, 1), 365) * 86_400_000), groups = await groupsOf(scope.places), g = new Map(groups.map((x) => [x.id, x])), ids = groups.map((x) => x.id).concat('-')
  const lives = await prisma.liveClass.findMany({ where: { groupId: { in: ids }, startedAt: { gte: since }, planPct: { not: null }, ...(scope.own ? { startedById: user.id } : {}) }, orderBy: { startedAt: 'desc' }, take: 500, select: { id: true, groupId: true, sessionId: true, startedById: true, startedAt: true, endedAt: true, planPct: true, planColour: true, planReport: true, feedback: true, feedbackNote: true } })
  const liveIds = lives.map((l) => l.id)
  const [names, looks, logs, adds, noPlan, faces] = await Promise.all([
    staffNames([...new Set(lives.map((l) => l.startedById))]),
    scope.own ? [] : prisma.liveObservation.findMany({ where: { liveId: { in: liveIds } } }),
    scope.own ? [] : prisma.liveTeamLog.findMany({ where: { liveId: { in: liveIds }, kind: 'STUCK', reason: { not: null } }, select: { sessionId: true, reason: true } }),
    scope.own ? [] : prisma.livePartLog.findMany({ where: { liveId: { in: liveIds }, status: 'ADDED', decision: null }, orderBy: { startedAt: 'desc' }, take: 100, select: { id: true, liveId: true, title: true, note: true } }),
    prisma.lessonNoPlan.findMany({ where: { groupId: { in: ids }, createdAt: { gte: since }, ...(scope.own ? { teacherId: (await prisma.teacher.findFirst({ where: { userId: user.id }, select: { id: true } }))?.id ?? '-' } : {}) }, orderBy: { date: 'desc' }, take: 200 }),
    scope.own ? [] : prisma.sessionMarkEntry.findMany({ where: { classSectionId: { in: ids }, sessionDate: { gte: since }, face: { not: null }, curriculumSessionId: { in: [...new Set(lives.map((l) => l.sessionId))].concat('-') } }, select: { classSectionId: true, curriculumSessionId: true, face: true } }),
  ])
  const sIds = [...new Set([...lives.map((l) => l.sessionId), ...noPlan.map((n) => n.sessionId)])]
  const sessions = new Map((await prisma.curriculumSession.findMany({ where: { id: { in: sIds } }, select: { id: true, number: true, titleAr: true, titleEn: true } })).map((s) => [s.id, `${s.number}. ${s.titleAr || s.titleEn}`]))
  const report = (l: (typeof lives)[number]) => l.planReport as unknown as LiveReport
  const happy = (f: { face: string | null }[]) => (f.length >= 3 ? Math.round((f.filter((y) => y.face === 'HAPPY').length / f.length) * 100) : null)
  const rows = lives.map((l) => { const r = report(l), o = looks.filter((y) => y.liveId === l.id); return { id: l.id, group: label(g.get(l.groupId)), place: g.get(l.groupId)?.campus.name ?? '', lesson: sessions.get(l.sessionId) ?? '—', by: names.get(l.startedById) ?? '—', at: l.startedAt, pct: l.planPct!, colour: l.planColour!, missedMust: r.missedMust, skipped: r.skipped.length, practice: r.practice, feedback: l.feedback, watched: o.length } })
  // S199: the same session of the curriculum across instructors and branches (never for an instructor)
  const bySession = scope.own ? [] : [...new Set(lives.map((l) => l.sessionId))].map((id) => {
    const mine = lives.filter((l) => l.sessionId === id), one = (list: typeof lives, name: string) => ({ name, n: list.length, pct: avg(list.map((l) => l.planPct!)) })
    const parts = new Map<string, { planned: number; spent: number[]; missed: number }>()
    for (const l of mine) for (const p of report(l).parts) { const k = parts.get(p.title) ?? { planned: p.planned, spent: [], missed: 0 }; if (p.spent !== null && p.status === 'DONE') k.spent.push(p.spent); else k.missed++; parts.set(p.title, k) }
    const slow = [...parts].map(([title, p]) => ({ title, planned: p.planned, spent: avg(p.spent), missed: p.missed })).filter((p) => p.missed || (p.spent !== null && p.spent > p.planned * 1.3)).sort((a, b) => (b.spent ?? 0) / b.planned - (a.spent ?? 0) / a.planned).slice(0, 3)
    return { id, lesson: sessions.get(id) ?? '—', n: mine.length, pct: avg(mine.map((l) => l.planPct!)), happy: happy(faces.filter((f) => f.curriculumSessionId === id)), slow,
      people: [...new Set(mine.map((l) => l.startedById))].map((u) => one(mine.filter((l) => l.startedById === u), names.get(u) ?? '—')), places: [...new Set(mine.map((l) => g.get(l.groupId)?.campus.name ?? '—'))].map((c) => one(mine.filter((l) => (g.get(l.groupId)?.campus.name ?? '—') === c), c)) }
  }).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))
  const waits = new Map<string, { place: string; reason: string; minutes: number; n: number }>()
  if (!scope.own) for (const l of lives) for (const w of report(l).waits) { const place = g.get(l.groupId)?.campus.name ?? '—', k = `${place}|${w.reason}`, x = waits.get(k) ?? { place, reason: w.reason, minutes: 0, n: 0 }; x.minutes += w.minutes; x.n++; waits.set(k, x) }
  return {
    own: scope.own, canWatch: can(user, 'approve'), canDecide: can(user, 'update'), rows,
    numbers: { sessions: rows.length, pct: avg(rows.map((r) => r.pct)), red: rows.filter((r) => r.colour === 'RED').length, noPlan: noPlan.length },
    bySession, waits: [...waits.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 10),
    faults: faultTable(logs.map((l) => ({ sessionId: l.sessionId, reason: l.reason! }))).slice(0, 30).map((f) => ({ ...f, lesson: sessions.get(f.sessionId) ?? '—' })),
    additions: adds.map((a) => { const l = lives.find((y) => y.id === a.liveId)!; return { id: a.id, title: a.title, note: a.note, lesson: sessions.get(l.sessionId) ?? '—', by: names.get(l.startedById) ?? '—' } }),
    noPlan: noPlan.map((n) => ({ id: n.id, group: label(g.get(n.groupId)), lesson: sessions.get(n.sessionId) ?? '—', date: n.date })),
    live: can(user, 'approve') ? await running(ids, g) : [],
  }
}
/** Lessons running now (the supervisor opens one from his place). */
async function running(groupIds: string[], g: Map<string, { className: string | null; sectionName: string | null; campus: { name: string } }>) {
  const lives = await prisma.liveClass.findMany({ where: { groupId: { in: groupIds }, endedAt: null, startedAt: { gte: new Date(Date.now() - 6 * 3_600_000) } }, orderBy: { startedAt: 'desc' }, take: 30, select: { id: true, groupId: true, startedAt: true } })
  return lives.map((l) => ({ id: l.id, group: label(g.get(l.groupId)), place: g.get(l.groupId)?.campus.name ?? '', at: l.startedAt }))
}

/** One session's report. */
export async function qualityOne(user: Who, liveId: string) {
  const scope = await qualityScope(user), l = await prisma.liveClass.findUnique({ where: { id: liveId } })
  if (!scope || !l) return planFail('NOT_FOUND', 'Not found', 'مش موجودة')
  const g = (await groupsOf(scope.places)).find((x) => x.id === l.groupId)
  if (!g || (scope.own && l.startedById !== user.id)) return planFail('FORBIDDEN', 'Not allowed', 'مش مسموح')
  const [s, names, looks, teams] = await Promise.all([
    prisma.curriculumSession.findUnique({ where: { id: l.sessionId }, select: { number: true, titleAr: true, titleEn: true } }), staffNames([l.startedById]),
    scope.own ? [] : prisma.liveObservation.findMany({ where: { liveId } }), prisma.liveTeam.findMany({ where: { liveId }, orderBy: { number: 'asc' } }),
  ])
  const who = looks.length ? await staffNames(looks.map((o) => o.observerId)) : new Map<string, string>()
  return {
    id: l.id, group: label(g), place: g.campus.name, lesson: `${s?.number ?? ''}. ${s?.titleAr || s?.titleEn || ''}`, by: names.get(l.startedById) ?? '—', at: l.startedAt, endedAt: l.endedAt, report: l.planReport as unknown as LiveReport | null, feedback: l.feedback, feedbackNote: l.feedbackNote,
    looks: looks.map((o) => ({ by: who.get(o.observerId) ?? '—', explain: o.explain, manage: o.manage, follow: o.follow, practice: o.practice, note: o.note })),
    teams: teams.map((t) => ({ number: t.number, names: ((t.members as { name: string }[]) ?? []).map((m) => m.name), status: t.status, point: t.point, stars: scorePct(t.score as Score | null), later: t.later })),
  }
}

// ───────── the supervisor watches (S197) ─────────
async function watched(user: Who, liveId: string) {
  if (!can(user, 'approve')) return planFail('FORBIDDEN', 'Not allowed', 'مش مسموح')
  const x = await livePlanOf(liveId)
  if (!x) return planFail('NOT_FOUND', 'Live lesson not found', 'الحصة المباشرة مش موجودة')
  const g = await prisma.classSection.findFirst({ where: { AND: [groupWhere(await loadPlaces(user)), { id: x.live.groupId }] } as never, select: { className: true, sectionName: true } })
  if (!g) return planFail('FORBIDDEN', 'Not in your places', 'مش في أماكنك')
  return { ...x, group: label(g) }
}
/** View only: nothing is written about the visit in the class, and the classroom addresses are not touched. */
export async function watchLive(user: Who, liveId: string, withContent: boolean) {
  const x = await watched(user, liveId), now = new Date()
  const [joins, plan, mine, names, teams] = await Promise.all([
    prisma.liveJoin.findMany({ where: { liveId }, select: { approved: true, lastSeenAt: true, hidden: true, step: true } }), planView(x), prisma.liveObservation.findUnique({ where: { liveId_observerId: { liveId, observerId: user.id } } }), staffNames([x.live.startedById]),
    prisma.liveTeam.findMany({ where: { liveId }, orderBy: { number: 'asc' }, select: { number: true, status: true, point: true, stuckOn: true } }),
  ])
  const devices: Record<string, number> = {}
  for (const j of joins) { const s = deviceState(j, now, x.live.step); devices[s] = (devices[s] ?? 0) + 1 }
  return {
    id: liveId, group: x.group, lesson: x.session?.titleAr || x.session?.titleEn || '', number: x.session?.number ?? 0, by: names.get(x.live.startedById) ?? '—', step: x.live.step, locked: x.live.locked, startedAt: x.live.startedAt, endedAt: x.live.endedAt, devices, teams,
    running: plan?.running ?? null, logs: plan?.logs.map((l) => ({ title: l.title || PART_LABEL[l.type as keyof typeof PART_LABEL]?.[1] || '', type: l.type, status: l.status, spent: l.spent, planned: l.planned })) ?? [], left: plan?.plan.parts.filter((p) => plan.left.includes(p.id)).map((p) => ({ title: p.title || PART_LABEL[p.type][1], type: p.type, minutes: p.minutes })) ?? [],
    mine: mine && { explain: mine.explain, manage: mine.manage, follow: mine.follow, practice: mine.practice, note: mine.note },
    ...(withContent ? { content: await liveContent(x.live.displayToken, 'screen').catch((e) => { if (e instanceof LiveError) return null; throw e }) } : {}),
  }
}
export async function observe(user: Who, liveId: string, v: { explain?: number | null; manage?: number | null; follow?: number | null; practice?: number | null; note?: string | null }) {
  const x = await watched(user, liveId)
  if (x.live.startedById === user.id) return planFail('FORBIDDEN', 'You taught this session yourself', 'إنت اللي بتدّي الحصة دي')
  await prisma.liveObservation.upsert({ where: { liveId_observerId: { liveId, observerId: user.id } }, create: { liveId, observerId: user.id, ...v }, update: v })
  return { ok: true }
}

// ───────── every day ─────────
/** Closes forgotten live lessons, and finds planned sessions taught without the live screen (yesterday and the day before). */
export async function qualityDaily() {
  const out = { closed: 0, noPlan: 0 }
  const open = await prisma.liveClass.findMany({ where: { endedAt: null, startedAt: { lt: new Date(Date.now() - 6 * 3_600_000) } }, take: 200, select: { id: true, startedAt: true } })
  for (const l of open) {
    const last = await prisma.livePartLog.findFirst({ where: { liveId: l.id }, orderBy: { startedAt: 'desc' }, select: { startedAt: true, planned: true } })
    await prisma.liveClass.update({ where: { id: l.id }, data: { endedAt: last ? new Date(last.startedAt.getTime() + last.planned * 60_000) : l.startedAt } })
    if (last) await freezePlan(l.id) // never followed at all → «without a plan» below
    out.closed++
  }
  if (!(await qualitySettings()).liveRequired) return out
  const today = cairoToday(), { sessionOf } = await import('@/lib/session-marks/engine')
  // only levels whose published curriculum has a plan somewhere
  const planned = await prisma.$queryRaw<{ id: string; editionId: string; levelId: string }[]>`SELECT s.id, s.editionId, e.levelId FROM CurriculumSession s JOIN CurriculumEdition e ON e.id = s.editionId WHERE s.plan IS NOT NULL AND e.status IN ('PUBLISHED','ARCHIVED')`
  if (!planned.length) return out
  const has = new Set(planned.map((p) => p.id)), levels = [...new Set(planned.map((p) => p.levelId))]
  for (const date of [addDays(today, -1), addDays(today, -2)]) {
    const day = new Date(`${date}T00:00:00.000Z`)
    const held = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: day, studentEnrollment: { classSection: { levelId: { in: levels } } } }, distinct: ['studentEnrollmentId'], select: { taughtByTeacherId: true, studentEnrollment: { select: { classSectionId: true } } } })
    for (const groupId of new Set(held.map((h) => h.studentEnrollment.classSectionId))) {
      if (await prisma.lessonNoPlan.count({ where: { groupId, date } })) continue
      const s = await sessionOf(groupId, date)
      if (!s.curriculumSessionId || !has.has(s.curriculumSessionId)) continue
      if (await prisma.livePartLog.count({ where: { liveId: { in: (await prisma.liveClass.findMany({ where: { groupId, sessionId: s.curriculumSessionId }, select: { id: true } })).map((l) => l.id).concat('-') } } })) continue
      await prisma.lessonNoPlan.create({ data: { groupId, sessionId: s.curriculumSessionId, date, teacherId: held.find((h) => h.studentEnrollment.classSectionId === groupId)?.taughtByTeacherId ?? null } }).catch(() => undefined)
      out.noPlan++
    }
  }
  return out
}
/** Today's work of a manager: sessions without a plan he has not looked at yet. */
export const noPlanWaiting = async (p: Places) => prisma.lessonNoPlan.count({ where: { seenAt: null, createdAt: { gte: new Date(Date.now() - 14 * 86_400_000) }, groupId: { in: (await groupsOf(p)).map((g) => g.id).concat('-') } } })
export const additionsWaiting = () => prisma.livePartLog.count({ where: { status: 'ADDED', decision: null, startedAt: { gte: new Date(Date.now() - 60 * 86_400_000) } } })
export async function noPlanSeen(user: Who) { const p = await loadPlaces(user); await prisma.lessonNoPlan.updateMany({ where: { seenAt: null, groupId: { in: (await groupsOf(p)).map((g) => g.id).concat('-') } }, data: { seenAt: new Date() } }) }

/** S206: tomorrow's planned sessions → what to prepare (materials × the expected teams, the checks). For the automatic task LESSON_PREP. */
export async function prepTomorrow(day = addDays(cairoToday(), 1)) {
  const { occurrencesFor } = await import('@/lib/groups/occurrences'), { groupLessons } = await import('@/lib/lms/engine'), { isHeld } = await import('@/lib/groups/gathering'), q = await qualitySettings()
  const levels = [...new Set((await prisma.$queryRaw<{ levelId: string }[]>`SELECT DISTINCT e.levelId FROM CurriculumSession s JOIN CurriculumEdition e ON e.id = s.editionId WHERE s.plan IS NOT NULL AND e.status IN ('PUBLISHED','ARCHIVED')`).map((x) => x.levelId))]
  if (!levels.length) return []
  const groups = await prisma.classSection.findMany({ where: { status: 'ACTIVE', levelId: { in: levels } }, select: { id: true, className: true, sectionName: true, campusId: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } } })
  if (!groups.length) return []
  const out: { ref: string; groupId: string; campusId: string; name: string; steps: string[]; teacherUserId: string | null; deadlineAt: Date }[] = []
  for (const o of await occurrencesFor({ groupIds: groups.map((g) => g.id) }, day, day)) {
    const slot = o.occurrences.find((y) => y.date === day && (y.status === 'SCHEDULED' || y.status === 'NOT_STARTED')), g = groups.find((y) => y.id === o.id)
    if (!slot?.sessionNumber || !g) continue
    // the very first session needs preparing too — not a group with nobody in it, nor one still waiting for children
    if (slot.status === 'NOT_STARTED' && (!g._count.enrollments || await isHeld(g.id))) continue
    const gl = await groupLessons(g.id).catch(() => null), cs = gl?.sessions.find((y) => y.number === gl.range.from - 1 + slot.sessionNumber!)
    const plan = cs ? readPlan((await prisma.curriculumSession.findUnique({ where: { id: cs.id }, select: { plan: true } }))?.plan) : null
    if (!plan || !(plan.materials.length || plan.setup.length)) continue
    const n = Math.max(1, g._count.enrollments)
    out.push({
      ref: `${g.id}:${day}`, groupId: g.id, campusId: g.campusId, name: `${label(g)} — ${slot.time}`, teacherUserId: o.teacherUserId, deadlineAt: new Date(cairoDateTimeToUtc(day, slot.time || '12:00').getTime() - q.prepHours * 3_600_000),
      steps: [`${teamsFor(n, plan.perTeam)} × فريق (${n} طلاب)`, ...(await materialsAt(plan, n, g.campusId)).map((m) => `${m.item} × ${m.count}${m.short ? ` ⚠️ ناقص ${m.short} في المكان` : ''}`), ...plan.setup, ...plan.safety.map((s) => `🦺 ${s}`)].slice(0, 20),
    })
  }
  return out
}
